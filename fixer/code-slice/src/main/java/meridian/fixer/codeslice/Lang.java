package meridian.fixer.codeslice;

import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;

/**
 * What the slice needs to know about a language, in one table for all twelve: how a block is shaped (Python by indent, Ruby
 * and Lua by "end", Bash and the brace languages by braces), what a function header looks like, how a function of a given
 * name is defined, and where the program starts. A new language is one entry here, nothing anywhere else.
 */
final class Lang {
    private Lang() { }

    enum Kind { PYTHON, RUBY, LUA, BASH, BRACE }

    static Kind kind(String lang) {
        if ("python".equals(lang)) return Kind.PYTHON;
        if ("ruby".equals(lang)) return Kind.RUBY;
        if ("lua".equals(lang)) return Kind.LUA;
        if ("bash".equals(lang)) return Kind.BASH;
        return Kind.BRACE;
    }

    private static final Pattern HEAD_PYTHON = Js.re("^\\s*(async\\s+)?(def|class)\\s+\\w+"),
        HEAD_RUBY = Js.re("^\\s*(def|class|module)\\s+"), HEAD_LUA = Js.re("^\\s*(local\\s+)?function\\b"),
        HEAD_BASH = Js.re("^\\s*(function\\s+\\w+|\\w+\\s*\\(\\s*\\))"),
        HEAD_BRACE = Js.re("^[A-Za-z_][^;]*\\)\\s*(const\\s*)?(->\\s*[^{]+)?\\{?\\s*$|^\\s*(pub\\s+)?(async\\s+)?(?:fn|fun)\\s+\\w+|^func\\s+|^\\s*(export\\s+)?(async\\s+)?function\\b|^\\s*(public|private|static|async|\\w+)\\s*\\w*\\s*\\([^;]*\\)\\s*\\{\\s*$");

    /** a line that starts a function, class or module */
    static Pattern head(Kind k) {
        switch (k) {
            case PYTHON: return HEAD_PYTHON;
            case RUBY: return HEAD_RUBY;
            case LUA: return HEAD_LUA;
            case BASH: return HEAD_BASH;
            default: return HEAD_BRACE;
        }
    }

    /** the line that defines a function called name */
    static Pattern definition(String lang, String name) {
        String n = name.replace("$", "\\$");
        switch (lang == null ? "" : lang) {
            case "python": return Js.re("^\\s*(async\\s+)?(def|class)\\s+" + n + "\\b");
            case "ruby": return Js.re("^\\s*def\\s+(self\\.)?" + n + "\\b");
            case "lua": return Js.re("^\\s*(local\\s+)?function\\s+([\\w.:]*[.:])?" + n + "\\s*\\(");
            case "bash": return Js.re("^\\s*(function\\s+" + n + "\\b|" + n + "\\s*\\(\\s*\\))");
            case "go": return Js.re("^func\\s+(\\([^)]*\\)\\s*)?" + n + "\\s*[\\[(]");
            case "rust": return Js.re("^\\s*(pub(\\([^)]*\\))?\\s+)?(const\\s+)?(async\\s+)?(unsafe\\s+)?fn\\s+" + n + "\\b");
            case "javascript": case "typescript":
                return Js.re("^\\s*(export\\s+)?(async\\s+)?function\\s*\\*?\\s*" + n + "\\b|^\\s*(export\\s+)?(const|let|var)\\s+" + n + "\\s*=\\s*(async\\s+)?(function|\\(|\\w+\\s*=>)|^\\s*(static\\s+|async\\s+|public\\s+|private\\s+)*" + n + "\\s*\\([^)]*\\)\\s*(:\\s*[^={]+)?\\{\\s*$");
            case "java":
                return Js.re("^\\s*(?:(?:public|protected|private|static|final|abstract|synchronized|native|default|override)\\s+)*(?:[\\w.$<>?,\\[\\] ]+\\s+)?" + n + "\\s*\\([^;]*\\)\\s*(?:throws [\\w., ]+\\s*)?\\{\\s*$");
            case "kotlin":
                return Js.re("^\\s*(?:(?:public|protected|private|internal|open|override|suspend|inline|tailrec|operator|infix|external)\\s+)*fun\\s+(?:<[^>]+>\\s*)?" + n + "\\s*\\(|^\\s*(?:(?:public|protected|private|internal|override)\\s+)*" + n + "\\s*\\([^)]*\\)\\s*[:=]");
            default: return Js.re("^[A-Za-z_][\\w\\s\\*&:<>,]*\\b" + n + "\\s*\\([^;]*$");   /* C, C++ */
        }
    }

    private static final Pattern MAIN_PYTHON = Js.re("^if __name__\\s*==|^def main\\b"), MAIN_GO = Js.re("^func main\\("),
        MAIN_RUST = Js.re("^\\s*fn main\\("), MAIN_OTHER = Js.re("\\bmain\\s*\\(");

    /** where the program starts */
    static Pattern main(String lang) {
        switch (lang == null ? "" : lang) {
            case "python": return MAIN_PYTHON;
            case "go": return MAIN_GO;
            case "rust": return MAIN_RUST;
            default: return MAIN_OTHER;
        }
    }

    /** words that look like calls but are the language's own (if (, print(, sizeof( ...) */
    static final Pattern KEYWORDS = Js.re("^(if|for|while|switch|return|sizeof|catch|function|elif|print|printf|puts|len|range|int|str|float|list|dict|set|tuple|new|typeof|match|defer|go|fn|func|def|end|then|do|and|or|not|in|is|let|const|var|local|require|include|static_cast|reinterpret_cast|const_cast|dynamic_cast)$");
}
