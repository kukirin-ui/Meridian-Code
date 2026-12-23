//! Supported programming languages and file extension / shebang detection.

use std::path::Path;

#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash)]
pub enum Lang {
    Python,
    JavaScript,
    TypeScript,
    Java,
    Kotlin,
    C,
    Cpp,
    Rust,
    Go,
    Shell,
    Lua,
    Ruby,
}

impl Lang {
    pub fn as_str(self) -> &'static str {
        match self {
            Lang::Python => "python",
            Lang::JavaScript => "javascript",
            Lang::TypeScript => "typescript",
            Lang::Java => "java",
            Lang::Kotlin => "kotlin",
            Lang::C => "c",
            Lang::Cpp => "cpp",
            Lang::Rust => "rust",
            Lang::Go => "go",
            Lang::Shell => "shell",
            Lang::Lua => "lua",
            Lang::Ruby => "ruby",
        }
    }

    pub fn from_name(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "python" | "py" => Some(Lang::Python),
            "javascript" | "js" | "jsx" | "mjs" | "cjs" => Some(Lang::JavaScript),
            "typescript" | "ts" | "tsx" | "mts" | "cts" => Some(Lang::TypeScript),
            "java" => Some(Lang::Java),
            "kotlin" | "kt" | "kts" => Some(Lang::Kotlin),
            "c" => Some(Lang::C),
            "cpp" | "c++" | "cxx" | "cc" | "hpp" => Some(Lang::Cpp),
            "rust" | "rs" => Some(Lang::Rust),
            "go" | "golang" => Some(Lang::Go),
            "shell" | "sh" | "bash" | "zsh" => Some(Lang::Shell),
            "lua" => Some(Lang::Lua),
            "ruby" | "rb" => Some(Lang::Ruby),
            _ => None,
        }
    }

    pub fn from_path(path: &Path) -> Option<Self> {
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        match ext.as_str() {
            "py" | "pyw" | "pyi" => Some(Lang::Python),
            "js" | "mjs" | "cjs" | "jsx" => Some(Lang::JavaScript),
            "ts" | "mts" | "cts" | "tsx" => Some(Lang::TypeScript),
            "java" => Some(Lang::Java),
            "kt" | "kts" => Some(Lang::Kotlin),
            "c" | "h" => Some(Lang::C),
            "cpp" | "cc" | "cxx" | "hpp" | "hh" | "hxx" | "h++" | "c++" => Some(Lang::Cpp),
            "rs" => Some(Lang::Rust),
            "go" => Some(Lang::Go),
            "sh" | "bash" | "zsh" => Some(Lang::Shell),
            "lua" => Some(Lang::Lua),
            "rb" | "rake" => Some(Lang::Ruby),
            _ => None,
        }
    }

    /// Fallback detection from a shebang line on extensionless scripts.
    pub fn from_shebang(first_line: &str) -> Option<Self> {
        let rest = first_line.strip_prefix("#!")?.trim();
        let lower = rest.to_ascii_lowercase();
        if lower.contains("python") {
            Some(Lang::Python)
        } else if lower.contains("bash") || lower.contains("zsh") || lower.ends_with("/sh") || lower.contains(" sh") {
            Some(Lang::Shell)
        } else if lower.contains("node") || lower.contains("deno") || lower.contains("bun") {
            Some(Lang::JavaScript)
        } else if lower.contains("ruby") {
            Some(Lang::Ruby)
        } else if lower.contains("lua") {
            Some(Lang::Lua)
        } else {
            None
        }
    }
}
