package meridian.reach;

/** What the page says when the database cannot be opened. The process stays up. */
public final class DbWords {
    private DbWords() { }

    public static String failed(String detail) {
        String why = detail == null || detail.length() == 0 ? "It gave no reason." : detail;
        return "Reach could not open its database. " + why;
    }
}
