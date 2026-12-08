package org.json;

/** As Android's: a checked exception. */
public class JSONException extends Exception {
    private static final long serialVersionUID = 1L;
    public JSONException(String s) { super(s); }
    public JSONException(String s, Throwable cause) { super(s, cause); }
}
