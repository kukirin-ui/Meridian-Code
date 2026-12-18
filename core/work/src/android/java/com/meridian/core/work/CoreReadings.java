package com.meridian.core.work;

import android.content.Context;

import org.json.JSONObject;

/** Core's own page reads the live readings the way the apps do: a lease ("page", renewed while the page asks) and the newest reading. */
public final class CoreReadings {
    private CoreReadings() { }

    /** asks for readings for the next 30 s and gives the newest one (null until the first reading is made) */
    public static String phone(Context c) {
        PhoneReader.lease(c, "core-page", true, null);
        PhoneReader.fast();
        JSONObject j = PhoneReader.latest();
        return j == null ? null : j.toString();
    }
}
