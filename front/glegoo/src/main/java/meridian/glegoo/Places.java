package meridian.glegoo;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Google's own places on the web, each opened in the owner's browser or in Google's app when he has it. Read and tried 2027-01-02. */
public final class Places {
    private Places() { }
    /** group (every: for every day, ai, build), id, name, what it is, address */
    static final String[][] ALL = {
        { "every", "search", "Search", "The web, pictures and news.", "https://www.google.com/" },
        { "every", "gmail", "Gmail", "Your mail.", "https://mail.google.com/" },
        { "every", "drive", "Drive", "Your files.", "https://drive.google.com/" },
        { "every", "docs", "Docs", "Documents.", "https://docs.google.com/document/" },
        { "every", "sheets", "Sheets", "Tables.", "https://docs.google.com/spreadsheets/" },
        { "every", "slides", "Slides", "Presentations.", "https://docs.google.com/presentation/" },
        { "every", "forms", "Forms", "Questions and answers from others.", "https://docs.google.com/forms/" },
        { "every", "vids", "Vids", "Films for work, put together in the browser.", "https://docs.google.com/videos/" },
        { "every", "calendar", "Calendar", "Your days.", "https://calendar.google.com/" },
        { "every", "tasks", "Tasks", "What is left to do.", "https://tasks.google.com/" },
        { "every", "keep", "Keep", "Notes and lists.", "https://keep.google.com/" },
        { "every", "photos", "Photos", "Your pictures and films.", "https://photos.google.com/" },
        { "every", "meet", "Meet", "Calls with picture and sound.", "https://meet.google.com/" },
        { "every", "chat", "Chat", "Messages for work.", "https://chat.google.com/" },
        { "every", "contacts", "Contacts", "The people you know.", "https://contacts.google.com/" },
        { "every", "maps", "Maps", "Places and ways there.", "https://www.google.com/maps" },
        { "every", "earth", "Earth", "The whole planet from above.", "https://earth.google.com/web/" },
        { "every", "translate", "Translate", "Texts, pictures and speech.", "https://translate.google.com/" },
        { "every", "youtube", "YouTube", "Films.", "https://www.youtube.com/" },
        { "every", "ytmusic", "YouTube Music", "Music.", "https://music.youtube.com/" },
        { "every", "ytstudio", "YouTube Studio", "Your own channel.", "https://studio.youtube.com/" },
        { "every", "play", "Play", "Apps and games.", "https://play.google.com/store" },
        { "every", "books", "Books", "Books to read and to search.", "https://books.google.com/" },
        { "every", "scholar", "Scholar", "Scientific papers.", "https://scholar.google.com/" },
        { "every", "news", "News", "What happened.", "https://news.google.com/" },
        { "every", "finance", "Finance", "Markets and money.", "https://www.google.com/finance/" },
        { "every", "travel", "Travel", "Flights and hotels.", "https://www.google.com/travel/" },
        { "every", "shopping", "Shopping", "Prices in shops.", "https://shopping.google.com/" },
        { "every", "wallet", "Wallet", "Cards and tickets.", "https://wallet.google.com/" },
        { "every", "classroom", "Classroom", "Classes and homework.", "https://classroom.google.com/" },
        { "every", "sites", "Sites", "A website without programming.", "https://sites.google.com/" },
        { "every", "blogger", "Blogger", "A blog.", "https://www.blogger.com/" },
        { "every", "groups", "Groups", "Talks by mail.", "https://groups.google.com/" },
        { "every", "alerts", "Alerts", "A mail when something new appears.", "https://www.google.com/alerts" },
        { "every", "arts", "Arts and Culture", "Museums of the world.", "https://artsandculture.google.com/" },
        { "every", "home", "Home", "The devices of your home.", "https://home.google.com/" },
        { "every", "find", "Find Hub", "Where your phone is.", "https://www.google.com/android/find/" },
        { "every", "account", "Account", "Your data, safety and payments.", "https://myaccount.google.com/" },
        { "every", "one", "Google One", "More room, and Google's plans.", "https://one.google.com/" },
        { "every", "takeout", "Takeout", "Take everything of yours with you.", "https://takeout.google.com/" },
        { "ai", "gemini", "Gemini", "Google's own talk with Gemini.", "https://gemini.google.com/" },
        { "ai", "aistudio", "AI Studio", "Try the models, and get your key.", "https://aistudio.google.com/" },
        { "ai", "notebooklm", "NotebookLM", "Questions to your own papers.", "https://notebooklm.google.com/" },
        { "ai", "colab", "Colab", "Python at Google.", "https://colab.research.google.com/" },
        { "ai", "flow", "Flow", "Films from words.", "https://labs.google/fx/tools/flow" },
        { "ai", "labs", "Labs", "What Google is trying out.", "https://labs.google/" },
        { "ai", "stitch", "Stitch", "Screens of an app from words.", "https://stitch.withgoogle.com/" },
        { "ai", "jules", "Jules", "An agent that works on your repository.", "https://jules.google.com/" },
        { "ai", "antigravity", "Antigravity", "Google's workbench for agents.", "https://antigravity.google/" },
        { "ai", "opal", "Opal", "Small AI apps without programming.", "https://opal.google/" },
        { "ai", "kaggle", "Kaggle", "Data, notebooks and contests.", "https://www.kaggle.com/" },
        { "ai", "gemma", "Gemma", "Google's open models.", "https://deepmind.google/models/gemma/" },
        { "build", "console", "Cloud console", "All of Google Cloud.", "https://console.cloud.google.com/" },
        { "build", "shell", "Cloud Shell", "A Linux machine in the browser.", "https://shell.cloud.google.com/" },
        { "build", "workstations", "Cloud Workstations", "Whole workplaces for programmers.", "https://console.cloud.google.com/workstations" },
        { "build", "firebase", "Firebase", "The server side of an app.", "https://console.firebase.google.com/" },
        { "build", "script", "Apps Script", "Programs inside Docs, Sheets and Gmail.", "https://script.google.com/" },
        { "build", "appsheet", "AppSheet", "Apps out of tables.", "https://www.appsheet.com/" },
        { "build", "looker", "Looker Studio", "Reports with charts.", "https://lookerstudio.google.com/" },
        { "build", "playconsole", "Play Console", "Put an app into the store.", "https://play.google.com/console" },
        { "build", "android", "Android for programmers", "Manuals and tools.", "https://developer.android.com/" },
        { "build", "devs", "Google for Developers", "Everything there is to build with.", "https://developers.google.com/" },
        { "build", "webstore", "Chrome Web Store", "Extensions for Chrome.", "https://chromewebstore.google.com/" },
        { "build", "fonts", "Fonts", "Free letters and icons.", "https://fonts.google.com/" },
        { "build", "pagespeed", "PageSpeed", "How fast a website is.", "https://pagespeed.web.dev/" },
        { "build", "searchconsole", "Search Console", "How Google sees your website.", "https://search.google.com/search-console" },
        { "build", "analytics", "Analytics", "Who visits your website.", "https://analytics.google.com/" },
        { "build", "tagmanager", "Tag Manager", "The tags of a website.", "https://tagmanager.google.com/" },
        { "build", "trends", "Trends", "What people search for.", "https://trends.google.com/" },
        { "build", "ads", "Ads", "Advertise.", "https://ads.google.com/" },
        { "build", "adsense", "AdSense", "Earn with a website.", "https://adsense.google.com/" },
        { "build", "admob", "AdMob", "Earn with an app.", "https://admob.google.com/" },
        { "build", "business", "Business Profile", "Your business on Maps.", "https://business.google.com/" },
        { "build", "merchant", "Merchant Center", "Your goods in Shopping.", "https://merchants.google.com/" },
        { "build", "admin", "Workspace admin", "The people and rules of a company.", "https://admin.google.com/" },
        { "build", "market", "Workspace Marketplace", "Additions for Docs, Gmail and the others.", "https://workspace.google.com/marketplace" },
        { "build", "startups", "Google for Startups", "Help and credits for a new company.", "https://startup.google.com/" },
    };
    public static List<Object> list() {
        List<Object> l = new ArrayList<>();
        for (String[] p : ALL) { Map<String, Object> m = new LinkedHashMap<>(); m.put("group", p[0]); m.put("id", p[1]); m.put("name", p[2]); m.put("about", p[3]); l.add(m); }
        return l;
    }
    /** the address of one, by its name; null for anything else */
    public static String url(String id) { for (String[] p : ALL) if (p[1].equals(id)) return p[4]; return null; }
}
