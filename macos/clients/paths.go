package clients

import "path/filepath"

// Homebrew's antigravity-cli cask links bin/agy to a generated shell
// wrapper. Resolve only this known layout to the signed staged executable.
// Do not open the wrapper, evaluate it or scan older installed versions.
func agyNativePath(path string) string {
	wrapper := filepath.Dir(path)
	staged := filepath.Dir(wrapper)
	if filepath.Base(path) == "agy" && filepath.Base(wrapper) == ".homebrew-command-wrappers" && agyCask(staged) {
		return filepath.Join(staged, "antigravity")
	}
	return path
}

func agyCask(staged string) bool {
	for _, prefix := range []string{"/opt/homebrew", "/usr/local"} {
		if filepath.Dir(staged) == filepath.Join(prefix, "Caskroom", "antigravity-cli") {
			return true
		}
	}
	return false
}

// Fixed installation locations only. No inherited PATH, executable near the
// application, or custom path from the web view. npm's JS launcher is skipped.
func macPaths(home, arch string) [providerCount][]string {
	join := filepath.Join
	local := join(home, ".local", "bin")
	paths := [providerCount][]string{
		codex: {
			join(home, ".codex", "bin", "codex"),
			join(local, "codex"),
			"/Applications/Codex.app/Contents/Resources/codex",
			join(home, "Applications", "Codex.app", "Contents", "Resources", "codex"),
		},
		claude:      {join(local, "claude")},
		antigravity: {join(local, "agy")},
	}
	target := "aarch64-apple-darwin"
	npmArch := "arm64"
	if arch == "amd64" {
		target = "x86_64-apple-darwin"
		npmArch = "x64"
	}
	for _, prefix := range []string{"/opt/homebrew", "/usr/local"} {
		for p, bin := range []string{"codex", "claude", "agy"} {
			paths[p] = append(paths[p], join(prefix, "bin", bin))
		}
	}
	for _, prefix := range []string{"/opt/homebrew", "/usr/local", join(home, ".npm-global"), join(home, ".local")} {
		pkg := join(prefix, "lib", "node_modules", "@openai", "codex")
		// Recent npm releases keep the native executable in bin/.
		for _, folder := range []string{"bin", "codex"} {
			vendor := join("vendor", target, folder, "codex")
			paths[codex] = append(paths[codex],
				join(pkg, "node_modules", "@openai", "codex-darwin-"+npmArch, vendor),
				join(pkg, vendor))
		}
	}
	return paths
}
