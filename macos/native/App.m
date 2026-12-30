// Plum Office's macOS shell. The only scripts with a native channel are the
// bundled main document. Output previews remain scriptless sandboxed frames.
#ifdef PLUM_CROSS
#import "BridgeABI.h"
typedef NSUInteger NSApplicationTerminateReply;
#define NSTerminateNow 1
#define NSTerminateCancel 0
#else
#import <Cocoa/Cocoa.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <WebKit/WebKit.h>
#import <errno.h>
#import <signal.h>
#import <stdlib.h>
#import <unistd.h>
#endif

static NSString *const clientCode =
@"(()=>{'use strict';"
 "const channel=new EventTarget();"
 "channel.postMessage=data=>window.webkit.messageHandlers.plum.postMessage(data);"
 "Object.defineProperty(window,'chrome',{value:Object.freeze({webview:channel})});"
 "Object.defineProperty(window,'__plumDispatch',{value:data=>channel.dispatchEvent(new MessageEvent('message',{data}))});"
 "})();";

static BOOL validID(id input) {
    if (![input isKindOfClass:[NSString class]]) return NO;
    NSString *value = input;
    if (value.length < 1 || value.length > 100) return NO;
    for (NSUInteger i=0; i<value.length; ++i) {
        unichar c=[value characterAtIndex:i];
        if (!(('0'<=c && c<='9') || ('a'<=c && c<='z') || ('A'<=c && c<='Z') ||
            c=='-' || c=='_' || c=='.' || c==':')) return NO;
    }
    return YES;
}
static BOOL sameURL(NSURL *url, NSURL *expected) {
    return url && expected && [url.absoluteString isEqualToString:expected.absoluteString];
}
static BOOL writeAll(int fd, NSData *data) {
    const unsigned char *p = data.bytes;
    NSUInteger left = data.length;
    while (left) {
        long n = write(fd,p,left);
        if (n == -1 && errno == EINTR) continue;
        if (n<=0) return NO;
        left-=n;
        p+=n;
    }
    return YES;
}
static NSMenu *section(NSMenu *bar,NSString *name) {
    NSMenuItem *item=[bar addItemWithTitle:name action:NULL keyEquivalent:@""];
    NSMenu *menu=[[NSMenu alloc] initWithTitle:name];
    item.submenu=menu;
    return menu;
}

@interface PlumApp : NSObject <NSApplicationDelegate,NSWindowDelegate,WKNavigationDelegate,WKUIDelegate,WKScriptMessageHandler> {
    NSWindow *window;
    WKWebView *web;
    NSURL *home;
    NSTask *task;
    NSFileHandle *input;
    NSFileHandle *output;
    dispatch_queue_t writer;
    NSMutableSet *busy;
    NSMutableSet *handled;
    BOOL saving;
    BOOL stopped;
    BOOL quitting;
    BOOL english;
    BOOL testing;
    BOOL loaded;
    BOOL received;
}
- (void)startTesting;
@end

@implementation PlumApp
- (void)startTesting {testing=YES;}
- (NSString *)tr:(NSString *)ko en:(NSString *)en {return english?en:ko;}

- (void)menus {
    NSMenu *bar=[NSMenu new];
    NSMenu *app=section(bar,@"Plum Office");
    [app addItemWithTitle:[self tr:@"Plum Office 가리기" en:@"Hide Plum Office"] action:@selector(hide:) keyEquivalent:@"h"];
    [app addItem:[NSMenuItem separatorItem]];
    [app addItemWithTitle:[self tr:@"Plum Office 종료" en:@"Quit Plum Office"] action:@selector(terminate:) keyEquivalent:@"q"];
    NSMenu *edit=section(bar,[self tr:@"편집" en:@"Edit"]);
    [edit addItemWithTitle:[self tr:@"실행 취소" en:@"Undo"] action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:[self tr:@"다시 실행" en:@"Redo"] action:@selector(redo:) keyEquivalent:@"Z"];
    [edit addItem:[NSMenuItem separatorItem]];
    [edit addItemWithTitle:[self tr:@"오려두기" en:@"Cut"] action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:[self tr:@"복사하기" en:@"Copy"] action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:[self tr:@"붙여넣기" en:@"Paste"] action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:[self tr:@"전체 선택" en:@"Select All"] action:@selector(selectAll:) keyEquivalent:@"a"];
    NSMenu *view=section(bar,[self tr:@"윈도우" en:@"Window"]);
    [view addItemWithTitle:[self tr:@"최소화" en:@"Minimize"] action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [view addItemWithTitle:[self tr:@"닫기" en:@"Close"] action:@selector(performClose:) keyEquivalent:@"w"];
    [NSApplication sharedApplication].mainMenu=bar;
}

- (BOOL)ask:(NSString *)text confirmation:(BOOL)question {
    if(testing || quitting) return NO;
    NSAlert *alert=[NSAlert new];
    alert.messageText=@"Plum Office";
    alert.informativeText=text;
    if (question) [alert addButtonWithTitle:[self tr:@"취소" en:@"Cancel"]];
    [alert addButtonWithTitle:[self tr:@"확인" en:@"OK"]];
    NSModalResponse answer=[alert runModal];
    return question && answer==NSAlertFirstButtonReturn+1;
}

- (void)send:(NSDictionary *)message {
    if (quitting || !sameURL(web.URL,home)) return;
    // No request or CLI output ever becomes executable JavaScript source.
    if (testing && [message[@"type"] isEqual:@"ready"]) {
        [web callAsyncJavaScript:@"window.__plumDispatch(payload); return window.__plumTestReady === true"
                       arguments:@{@"payload":message} inFrame:nil inContentWorld:[WKContentWorld pageWorld]
               completionHandler:^(id result, NSError *error) {
            if (error || ![result boolValue]) exit(5);
            self->received=YES;
            [self checkLoaded];
        }];
        return;
    }
    [web callAsyncJavaScript:@"window.__plumDispatch(payload)" arguments:@{@"payload":message}
                    inFrame:nil inContentWorld:[WKContentWorld pageWorld] completionHandler:nil];
}

- (void)checkLoaded {
    if (!testing || !loaded || !received) return;
    [web evaluateJavaScript:@"Boolean(document.querySelector('#ask') && document.querySelector('#bar').children.length && typeof window.__plumDispatch==='function' && window.Planner?.teams.length>=11 && window.Planner?.store?.community.length>0)"
         completionHandler:^(id result, NSError *error) {
        exit(!error && [result boolValue] ? 0 : 3);
    }];
}
- (void)timedOut:(id)sender {if(testing) exit(4);}
- (void)receive:(NSDictionary *)message {
    if (quitting || stopped) return;
    NSString *kind=message[@"type"];
    if ([@[@"canceled",@"done",@"error"] containsObject:kind] && validID(message[@"id"]))
        [busy removeObject:message[@"id"]];
    [self send:message];
}

- (void)disconnect {
    if (stopped || quitting) return;
    stopped=YES;
    if (testing) exit(5);
    if (!loaded) return;
    [self send:@{@"type":@"ready",@"available":@(NO),@"models":[NSArray array],@"providers":@(NO),@"usageSources":@(NO)}];
    [self ask:[self tr:@"AI 연결이 중단됐어요. 입력한 내용을 확인하고 앱을 다시 열어 주세요. 직접 전달도 사용할 수 있어요."
                      en:@"The AI connection closed. Check your work and reopen Plum Office. Manual handoff is also available."] confirmation:NO];
}

- (void)readReplies {
    unsigned char buf[16384];
    NSMutableData *line=[NSMutableData new];
    int fd=output.fileDescriptor;
    for (;;) {
        long count=read(fd,buf,sizeof buf);
        if (count<0 && errno==EINTR) continue;
        if (count<=0) break;
        @autoreleasepool {
            NSUInteger begin=0;
            for (NSUInteger i=0;i<(NSUInteger)count;++i) {
                if (buf[i]!='\n') continue;
                [line appendBytes:buf+begin length:i-begin];
                begin=i+1;
                id data=[NSJSONSerialization JSONObjectWithData:line options:0 error:NULL];
                if ([data isKindOfClass:[NSDictionary class]]) {
                    dispatch_async(dispatch_get_main_queue(),^{[self receive:data];});
                }
                line=[NSMutableData new];
            }
            [line appendBytes:buf+begin length:count-begin];
            if (line.length>8*1024*1024)break;
        }
    }
    dispatch_async(dispatch_get_main_queue(),^{[self disconnect];});
}

- (BOOL)connect {
    task=[NSTask new];
    task.executableURL=[[[NSBundle mainBundle] bundleURL] URLByAppendingPathComponent:@"Contents/Helpers/PlumBridge"];
    task.arguments=@[@"--bridge"];
    NSPipe *fromHost=[NSPipe pipe], *toHost=[NSPipe pipe];
    task.standardInput=fromHost;
    task.standardOutput=toHost;
    input=fromHost.fileHandleForWriting;
    output=toHost.fileHandleForReading;
    if (![task launchAndReturnError:NULL]) return NO;
    writer=dispatch_queue_create("org.plumoffice.write",DISPATCH_QUEUE_SERIAL);
    dispatch_async(dispatch_queue_create("org.plumoffice.read",DISPATCH_QUEUE_SERIAL),^{
        @autoreleasepool { [self readReplies]; }
    });
    return YES;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    busy=[NSMutableSet new];
    handled=[NSMutableSet new];
    WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
    if(testing) cfg.websiteDataStore=[WKWebsiteDataStore nonPersistentDataStore];
    if ([self connect]) {
        [cfg.userContentController addScriptMessageHandler:self name:@"plum"];
        [cfg.userContentController addUserScript:[[WKUserScript alloc] initWithSource:(testing?[clientCode stringByAppendingString:@"window.chrome.webview.addEventListener('message',e=>{if(e.data?.type==='ready')window.__plumTestReady=true});"]:clientCode)
            injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    } else {
        stopped=YES;
        if (testing) exit(2);
    }
    home=[[[NSBundle mainBundle] resourceURL] URLByAppendingPathComponent:@"Web/index.html"];
    NSRect frame=NSMakeRect(0,0,1180,748);
    web=[[WKWebView alloc] initWithFrame:frame configuration:cfg];
    web.navigationDelegate=self;
    web.UIDelegate=self;
    // The self-test builds the same menus and window but never shows them.
    if (testing) [self performSelector:@selector(timedOut:) withObject:nil afterDelay:25];
    [self menus];
    window=[[NSWindow alloc] initWithContentRect:frame styleMask:
     NSWindowStyleMaskTitled|NSWindowStyleMaskResizable|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable
     backing:NSBackingStoreBuffered defer:NO];
    window.title=@"Plum Office";
    window.delegate=self;
    window.releasedWhenClosed=NO;
    window.contentMinSize=NSMakeSize(780,540);
    window.contentView=web;
    [window center];
    if (!testing) {
        [window setFrameAutosaveName:@"PlumOfficeWorkspace"];
        [window makeKeyAndOrderFront:nil];
        [[NSApplication sharedApplication] activate];
    }
    [web loadFileURL:home allowingReadAccessToURL:home.URLByDeletingLastPathComponent];
}

- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)action
 decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *url=action.request.URL;
    BOOL allow = action.targetFrame && (action.targetFrame.isMainFrame
        ? sameURL(url,home)
        : [@[@"about:srcdoc",@"about:blank"] containsObject:url.absoluteString]);
    decide(allow?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
    if (!sameURL(view.URL,home))return;
    loaded=YES;
    [self checkLoaded];
    if (stopped) [self ask:[self tr:@"AI 연결 도우미를 시작할 수 없어 직접 전달 모드로 열었어요."
                                  en:@"The AI helper could not start. Manual handoff is available."] confirmation:NO];
}
- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {
    if(testing) exit(6);
    [self ask:[self tr:@"시작 화면을 불러오지 못했습니다. 원본 ZIP을 다시 풀어 주세요."
                      en:@"The workspace could not load. Extract a fresh copy of the original ZIP."] confirmation:NO];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)view {
    if (testing) exit(7);
    [self ask:[self tr:@"화면이 중단됐어요. 안전하게 종료하고 다시 열어 주세요."
                      en:@"The web view stopped. Please quit and reopen Plum Office."] confirmation:NO];
    [[NSApplication sharedApplication] terminate:self];
}

- (void)exported:(NSString *)request status:(NSString *)status {
    [self send:@{@"type":@"exported",@"id":request,@"status":status}];
}

- (void)save:(NSDictionary *)m ext:(NSString *)ext {
    NSString *request=m[@"id"];
    NSString *text=m[@"text"];
    BOOL html=[ext isEqual:@"html"];
    if (m.count!=3 || saving || [handled containsObject:request] ||
        ![text isKindOfClass:[NSString class]] || text.length>(html?300000:12*1024*1024) ||
        [text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]].length==0) {
        [self exported:request status:@"error"];
        return;
    }
    NSData *bytes=[text dataUsingEncoding:NSUTF8StringEncoding];
    if (!bytes || bytes.length>12*1024*1024) {
        [self exported:request status:@"error"];
        return;
    }
    const unsigned char *raw=bytes.bytes;
    for (NSUInteger i=0;i<bytes.length;++i) if (raw[i]==0) {
        [self exported:request status:@"error"];
        return;
    }
    [handled addObject:request];
    saving=YES;
    NSSavePanel *panel=[NSSavePanel savePanel];
    NSString *name=[m[@"op"] isEqual:@"exportBackup"]?@"Plum Office backup.":
        [m[@"op"] isEqual:@"exportWorkflow"]?@"Plum Office workflow.":@"Plum Office.";
    panel.nameFieldStringValue=[name stringByAppendingString:ext];
    panel.allowsOtherFileTypes=NO;
    UTType *type=[UTType typeWithFilenameExtension:ext];
    if(type) panel.allowedContentTypes=@[type];
    [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse result) {
        self->saving=NO;
        NSString *status=@"canceled";
        if (result==NSModalResponseOK) {
            NSMutableData *payload=[NSMutableData data];
            if (html) [payload appendBytes:"\xef\xbb\xbf" length:3];
            [payload appendData:bytes];
            status=[panel.URL.pathExtension.lowercaseString isEqual:ext] &&
                [payload writeToURL:panel.URL options:NSDataWritingAtomic error:NULL] ? @"done":@"error";
        }
        [self exported:request status:status];
    }];
}

- (void)guide:(NSDictionary *)m {
    NSDictionary *sites=@{@"codex":@"https://developers.openai.com/codex/cli/",
        @"claude":@"https://code.claude.com/docs/en/quickstart",
        @"antigravity":@"https://antigravity.google/docs/cli/headless/"};
    NSString *request=m[@"id"];
    NSString *link=[m[@"provider"] isKindOfClass:[NSString class]] ? sites[m[@"provider"]] : nil;
    BOOL ok=NO;
    if(m.count==4 && link && [@[@"install",@"login"] containsObject:m[@"action"]] && ![handled containsObject:request]){
        [handled addObject:request];
        ok=[[NSWorkspace sharedWorkspace] openURL:[NSURL URLWithString:link]];
    }
    [self send:@{@"type":@"providerAction",@"id":request,@"ok":@(ok)}];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (quitting || stopped || web!=message.webView || !message.frameInfo.isMainFrame ||
        !sameURL(web.URL,home) || !sameURL(message.frameInfo.request.URL,home) ||
        ![message.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *m=message.body;
    NSString *op=m[@"op"];
    if (![op isKindOfClass:[NSString class]]) return;
    if ([op isEqual:@"locale"]) {
        english=[m[@"lang"] isEqual:@"en"];
        if (!testing) [self menus];
    } else if (![op isEqual:@"ping"]) {
        if (testing || !validID(m[@"id"])) return;
        NSDictionary *formats=@{@"exportHtml":@"html",@"exportMarkdown":@"md",
            @"exportBackup":@"json",@"exportWorkflow":@"json"};
        if (formats[op]) { [self save:m ext:formats[op]]; return; }
        if ([op isEqual:@"providerAction"]) { [self guide:m]; return; }
        if (![@[@"start",@"cancel",@"providers",@"enableProviders",@"usageSources"] containsObject:op]) return;
    }
    NSData *raw=[NSJSONSerialization dataWithJSONObject:m options:0 error:NULL];
    if (!raw || raw.length>320000) {
        if (validID(m[@"id"])) [self send:@{@"type":@"error",@"id":m[@"id"],
            @"message":[self tr:@"요청 길이를 줄여 주세요." en:@"Please shorten the request."]}];
        return;
    }
    if ([op isEqual:@"start"]) [busy addObject:m[@"id"]];
    NSMutableData *line=[NSMutableData data];
    [line appendData:raw]; [line appendBytes:"\n" length:1];
    dispatch_async(writer,^{
        if (!writeAll(self->input.fileDescriptor,line))
            dispatch_async(dispatch_get_main_queue(),^{[self disconnect];});
    });
}

- (void)webView:(WKWebView *)view runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters
 initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))completion {
    if (testing || !frame.isMainFrame || !sameURL(web.URL,home)) {completion(nil); return;}
    NSOpenPanel *chooser=[NSOpenPanel openPanel];
    chooser.canChooseFiles=!parameters.allowsDirectories;
    chooser.canChooseDirectories=parameters.allowsDirectories;
    chooser.allowsMultipleSelection=parameters.allowsMultipleSelection;
    [chooser beginSheetModalForWindow:window completionHandler:^(NSModalResponse result) {
        completion(result==NSModalResponseOK?chooser.URLs:nil);
    }];
}
- (void)webView:(WKWebView *)v runJavaScriptAlertPanelWithMessage:(NSString *)text
 initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completion {
    if (frame.isMainFrame && sameURL(v.URL,home)) [self ask:text confirmation:NO];
    completion();
}
- (void)webView:(WKWebView *)v runJavaScriptConfirmPanelWithMessage:(NSString *)text
 initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completion {
    completion(frame.isMainFrame && sameURL(v.URL,home) && [self ask:text confirmation:YES]);
}
- (BOOL)windowShouldClose:(NSWindow *)sender {
    [[NSApplication sharedApplication] terminate:self];
    return NO;
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    if (saving) return NSTerminateCancel;
    if (busy.count && !stopped &&
        ![self ask:[self tr:@"진행 중인 작업을 중단하고 종료할까요?"
                        en:@"Stop running work and quit?"] confirmation:YES]) return NSTerminateCancel;
    return NSTerminateNow;
}
- (void)applicationWillTerminate:(NSNotification *)note {
    quitting=YES;
    // The OS closes the sole writer on exit. The bridge sees EOF and cancels
    // every child process group, even if the app exits unexpectedly.
    [input closeAndReturnError:NULL];
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        signal(SIGPIPE,SIG_IGN);
        BOOL smoke=argc==2 && __builtin_strcmp(argv[1],"--plum-self-test")==0;
        NSApplication *app=[NSApplication sharedApplication];
        [app setActivationPolicy:smoke?NSApplicationActivationPolicyProhibited:NSApplicationActivationPolicyRegular];
        static PlumApp *delegate;
        delegate=[PlumApp new];
        if (smoke) [delegate startTesting];
        app.delegate=delegate;
        [app run];
    }
    return 0;
}
