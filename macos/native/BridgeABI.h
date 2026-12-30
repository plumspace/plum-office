// Public selectors used by the optional SDK-free, non-Apple cross build.
// The supported macOS build compiles App.m against the actual system headers.
#pragma once
typedef unsigned long NSUInteger;
typedef long NSInteger;
typedef double CGFloat;
typedef struct { CGFloat x,y; } NSPoint;
typedef struct { CGFloat width,height; } NSSize;
typedef struct { NSPoint origin; NSSize size; } NSRect;
typedef struct { NSUInteger location,length; } NSRange;
#if defined(__arm64__)
typedef _Bool BOOL;
#else
typedef signed char BOOL;
#endif
#define NSMakeRect(x,y,w,h) ((NSRect){{x,y},{w,h}})
#define NSMakeSize(w,h) ((NSSize){w,h})
#define YES ((BOOL)1)
#define NO ((BOOL)0)
#define nil ((id)0)
#define NULL ((void*)0)
#define NSUTF8StringEncoding 4
#define NSWindowStyleMaskTitled 1
#define NSWindowStyleMaskClosable 2
#define NSWindowStyleMaskMiniaturizable 4
#define NSWindowStyleMaskResizable 8
#define NSBackingStoreBuffered 2
#define NSApplicationActivationPolicyRegular 0
#define NSApplicationActivationPolicyProhibited 2
#define NSAlertFirstButtonReturn 1000
#define NSModalResponseOK 1
#define NSDataWritingAtomic 1
#define WKUserScriptInjectionTimeAtDocumentStart 0
#define WKNavigationActionPolicyCancel 0
#define WKNavigationActionPolicyAllow 1
#define SIGPIPE 13
#define SIG_IGN ((void (*)(int))1)
typedef NSInteger WKNavigationActionPolicy;
typedef NSInteger NSModalResponse;
typedef unsigned short unichar;
typedef struct dispatch_queue_s *dispatch_queue_t;
extern struct dispatch_queue_s _dispatch_main_q;
#define dispatch_get_main_queue() (&_dispatch_main_q)
extern dispatch_queue_t dispatch_queue_create(const char *, void *);
#define DISPATCH_QUEUE_SERIAL NULL
extern void dispatch_async(dispatch_queue_t, void (^)(void));
extern long read(int, void *, unsigned long);
extern long write(int, const void *, unsigned long);
extern void (*signal(int, void(*)(int)))(int);
extern void exit(int) __attribute__((noreturn));
extern int *__error(void);
#define errno (*__error())
#define EINTR 4
@protocol NSApplicationDelegate @end
@protocol NSWindowDelegate @end
@protocol WKNavigationDelegate @end
@protocol WKUIDelegate @end
@protocol WKScriptMessageHandler @end
@class NSString,NSNumber,NSData,NSArray,NSDictionary,NSError,NSURL,NSMenu,NSMenuItem,NSNotification,NSCharacterSet,WKWebViewConfiguration, WKNavigation, WKFrameInfo;
__attribute__((objc_root_class))
@interface NSObject {
    // The root class owns the first pointer of every object. Without it the
    // compiler places a subclass's first ivar at offset 0, on top of isa.
    Class isa;
}
+ (instancetype)alloc;
+ (instancetype)new;
+ (Class)class;
- (instancetype)init;
- (BOOL)isKindOfClass:(Class)cls;
- (BOOL)isEqual:(id)other;
- (void)performSelector:(SEL)selector withObject:(id)argument afterDelay:(double)seconds;
@end
@interface NSString : NSObject
- (BOOL)isEqualToString:(NSString *)s;
- (BOOL)hasPrefix:(NSString *)s;
- (NSData *)dataUsingEncoding:(NSUInteger)encoding;
- (instancetype)initWithData:(NSData*)data encoding:(NSUInteger)encoding;
- (NSString *)stringByAppendingString:(NSString*)s;
- (NSString *)stringByTrimmingCharactersInSet:(NSCharacterSet*)set;
- (NSRange)rangeOfCharacterFromSet:(NSCharacterSet*)set;
- (unichar)characterAtIndex:(NSUInteger)index;
@property(readonly) NSUInteger length;
@property(readonly) NSString *pathExtension;
@property(readonly) NSString *lowercaseString;
@end
@interface NSNumber : NSObject
+ (NSNumber *)numberWithBool:(BOOL)b;
@property(readonly) BOOL boolValue;
@end
@interface NSCharacterSet : NSObject
+ (instancetype)newlineCharacterSet;
+ (instancetype)whitespaceAndNewlineCharacterSet;
@end
@interface NSArray<__covariant ObjectType> : NSObject
+ (instancetype)array;
+ (instancetype)arrayWithObjects:(const id [])elements count:(NSUInteger)n;
- (BOOL)containsObject:(id)element;
- (ObjectType)objectAtIndexedSubscript:(NSUInteger)i;
@property(readonly) NSUInteger count;
@end
@interface NSDictionary<__covariant KeyType, __covariant ObjectType> : NSObject
+ (instancetype)dictionaryWithObjects:(const id [])objects forKeys:(const id [])keys count:(NSUInteger)n;
- (ObjectType)objectForKeyedSubscript:(KeyType)key;
@property(readonly) NSUInteger count;
@end
@interface NSMutableSet : NSObject
- (BOOL)containsObject:(id)value;
- (void)addObject:(id)value;
- (void)removeObject:(id)value;
@property(readonly) NSUInteger count;
@end
@interface NSData : NSObject
@property(readonly) NSUInteger length;
@property(readonly) const void *bytes;
- (BOOL)writeToURL:(NSURL*)url options:(NSUInteger)options error:(NSError **)error;
@end
@interface NSMutableData : NSData
+ (instancetype)data;
- (void)appendBytes:(const void*)bytes length:(NSUInteger)n;
- (void)appendData:(NSData*)data;
@end
@interface NSJSONSerialization : NSObject
+ (id)JSONObjectWithData:(NSData*)data options:(NSUInteger)flags error:(NSError**)error;
+ (NSData*)dataWithJSONObject:(id)object options:(NSUInteger)flags error:(NSError**)error;
@end
@interface NSURL : NSObject
+ (instancetype)URLWithString:(NSString *)string;
- (NSURL*)URLByAppendingPathComponent:(NSString *)component;
@property(readonly) NSString *pathExtension;
@property(readonly) NSString *absoluteString;
@property(readonly) NSURL *URLByDeletingLastPathComponent;
@end
@interface NSBundle : NSObject
+ (instancetype)mainBundle;
@property(readonly) NSURL *bundleURL;
@property(readonly) NSURL *resourceURL;
@end
@interface NSURLRequest : NSObject
@property(readonly) NSURL *URL;
@end
@interface NSFileHandle : NSObject
@property(readonly) int fileDescriptor;
- (BOOL)closeAndReturnError:(NSError**)error;
@end
@interface NSPipe : NSObject
+ (instancetype)pipe;
@property(readonly) NSFileHandle *fileHandleForWriting;
@property(readonly) NSFileHandle *fileHandleForReading;
@end
@interface NSTask : NSObject
@property(copy) NSURL *executableURL;
@property(copy) NSArray *arguments;
@property(strong) id standardInput;
@property(strong) id standardOutput;
@property(strong) id standardError;
- (BOOL)launchAndReturnError:(NSError**)error;
@end
@interface NSApplication : NSObject
+ (instancetype)sharedApplication;
@property(weak) id delegate;
@property(strong) NSMenu *mainMenu;
- (BOOL)setActivationPolicy:(NSInteger)policy;
- (void)activate;
- (void)run;
- (void)terminate:(id)sender;
- (void)hide:(id)sender;
@end
@interface NSView : NSObject @end
@interface NSWindow : NSObject
- (instancetype)initWithContentRect:(NSRect)rect styleMask:(NSUInteger)style backing:(NSUInteger)backing defer:(BOOL)flag;
@property(copy) NSString *title;
@property(strong) NSView *contentView;
@property(weak) id delegate;
@property BOOL releasedWhenClosed;
@property NSSize contentMinSize;
- (void)center;
- (void)makeKeyAndOrderFront:(id)sender;
- (BOOL)setFrameAutosaveName:(NSString*)name;
- (void)performClose:(id)sender;
- (void)performMiniaturize:(id)sender;
@end
@interface NSMenu : NSObject
- (instancetype)initWithTitle:(NSString*)title;
- (void)addItem:(NSMenuItem*)item;
- (NSMenuItem*)addItemWithTitle:(NSString*)title action:(SEL)sel keyEquivalent:(NSString*)key;
@end
@interface NSMenuItem : NSObject
+ (instancetype)separatorItem;
@property(strong) NSMenu *submenu;
@end
@interface NSAlert : NSObject
@property(copy) NSString *messageText;
@property(copy) NSString *informativeText;
- (id)addButtonWithTitle:(NSString*)label;
- (NSModalResponse)runModal;
@end
@interface NSWorkspace : NSObject
+ (instancetype)sharedWorkspace;
- (BOOL)openURL:(NSURL*)url;
@end
@interface UTType : NSObject
+ (instancetype)typeWithFilenameExtension:(NSString*)ext;
@end
@interface NSSavePanel : NSWindow
+ (instancetype)savePanel;
@property(copy) NSString *nameFieldStringValue;
@property(copy) NSArray *allowedContentTypes;
@property BOOL allowsOtherFileTypes;
@property(readonly) NSURL *URL;
- (void)beginSheetModalForWindow:(NSWindow*)window completionHandler:(void (^)(NSModalResponse))handler;
@end
@interface NSOpenPanel : NSSavePanel
+ (instancetype)openPanel;
@property BOOL canChooseDirectories;
@property BOOL canChooseFiles;
@property BOOL allowsMultipleSelection;
@property(readonly) NSArray *URLs;
@end
@interface WKOpenPanelParameters : NSObject
@property(readonly) BOOL allowsMultipleSelection;
@property(readonly) BOOL allowsDirectories;
@end
@interface WKWebView : NSView
- (instancetype)initWithFrame:(NSRect)frame configuration:(WKWebViewConfiguration *)configuration;
@property(weak) id navigationDelegate;
@property(weak) id UIDelegate;
@property(readonly) NSURL *URL;
- (WKNavigation *)loadFileURL:(NSURL *)url allowingReadAccessToURL:(NSURL *)folder;
- (void)callAsyncJavaScript:(NSString *)text arguments:(NSDictionary *)args inFrame:(WKFrameInfo*)frame inContentWorld:(id)world completionHandler:(void (^)(id,NSError*))handler;
- (void)evaluateJavaScript:(NSString *)text completionHandler:(void (^)(id,NSError *))handler;
@end
@interface WKWebsiteDataStore : NSObject
+ (instancetype)nonPersistentDataStore;
@end
@interface WKUserScript : NSObject
- (instancetype)initWithSource:(NSString*)script injectionTime:(NSInteger)time forMainFrameOnly:(BOOL)flag;
@end
@interface WKUserContentController : NSObject
- (void)addUserScript:(WKUserScript*)script;
- (void)addScriptMessageHandler:(id)handler name:(NSString*)name;
@end
@interface WKWebViewConfiguration : NSObject
@property(strong) WKWebsiteDataStore *websiteDataStore;
@property(strong) WKUserContentController *userContentController;
@end
@interface WKContentWorld : NSObject
+ (instancetype)pageWorld;
@end
@interface WKFrameInfo : NSObject
@property(readonly,getter=isMainFrame) BOOL mainFrame;
@property(readonly) NSURLRequest *request;
@end
@interface WKScriptMessage : NSObject
@property(readonly) id body;
@property(readonly) WKFrameInfo *frameInfo;
@property(readonly) WKWebView *webView;
@end
@interface WKNavigationAction : NSObject
@property(readonly) WKFrameInfo *targetFrame;
@property(readonly) NSURLRequest *request;
@end
@interface NSResponder : NSObject
- (void)copy:(id)sender;
- (void)paste:(id)sender;
- (void)cut:(id)sender;
- (void)selectAll:(id)sender;
- (void)undo:(id)sender;
- (void)redo:(id)sender;
@end
