# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 557-594 (appInstalled)
.method public appInstalled(Ljava/lang/String;)Z
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    const/4 v0, 0x0

    if-eqz p1, :cond_1

    invoke-virtual {p1}, Ljava/lang/String;->length()I

    move-result v1

    if-nez v1, :cond_0

    goto :goto_0

    :cond_0
    :try_start_0
    iget-object v1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v1}, Landroid/content/Context;->getPackageManager()Landroid/content/pm/PackageManager;

    move-result-object v1

    invoke-virtual {v1, p1, v0}, Landroid/content/pm/PackageManager;->getPackageInfo(Ljava/lang/String;I)Landroid/content/pm/PackageInfo;
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    const/4 p1, 0x1

    return p1

    :catch_0
    :cond_1
    :goto_0
    return v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 5196-5548 (open)
.method public open(Ljava/lang/String;)V
    .locals 114
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    invoke-static/range {p1 .. p1}, Lcom/meridian/port/NavGuard;->allowOpen(Ljava/lang/String;)Z

    move-result v0

    if-nez v0, :cond_open_ok

    return-void

    :cond_open_ok

    move-object/from16 v0, p0

    if-nez p1, :cond_0

    return-void

    :cond_0
    invoke-virtual/range {p1 .. p1}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object v1

    iget-object v2, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v3, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v2}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    const-string v2, "mailto:kalyx.solutions@proton.me"

    invoke-virtual {v1, v2}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v2

    if-eqz v2, :cond_3

    goto/16 :goto_1

    :cond_3
    const-string v2, "https://"

    invoke-virtual {v1, v2}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v2

    if-nez v2, :cond_4

    goto/16 :goto_2

    :cond_4
    :try_start_0
    invoke-static {v1}, Landroid/net/Uri;->parse(Ljava/lang/String;)Landroid/net/Uri;

    move-result-object v2

    invoke-virtual {v2}, Landroid/net/Uri;->getHost()Ljava/lang/String;

    move-result-object v2
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    if-nez v2, :cond_5

    goto/16 :goto_2

    :cond_5
    invoke-virtual {v2}, Ljava/lang/String;->toLowerCase()Ljava/lang/String;

    move-result-object v2

    const-string v108, "w3.org"

    const-string v109, "wiktionary.org"

    const-string v3, "github.com"

    const-string v4, "wikipedia.org"

    const-string v5, "discord.com"

    const-string v6, "f-droid.org"

    const-string v7, "wiki.termux.com"

    const-string v8, "gitlab.com"

    const-string v9, "codeberg.org"

    const-string v10, "developer.android.com"

    const-string v11, "source.android.com"

    const-string v12, "kernel.org"

    const-string v13, "man7.org"

    const-string v14, "python.org"

    const-string v15, "nodejs.org"

    const-string v16, "npmjs.com"

    const-string v17, "pypi.org"

    const-string v18, "stackoverflow.com"

    const-string v19, "reddit.com"

    const-string v20, "news.ycombinator.com"

    const-string v21, "khronos.org"

    const-string v22, "gnu.org"

    const-string v23, "play.google.com"

    const-string v24, "termux.dev"

    const-string v25, "rust-lang.org"

    const-string v26, "crates.io"

    const-string v27, "go.dev"

    const-string v28, "mozilla.org"

    const-string v29, "archlinux.org"

    const-string v30, "debian.org"

    const-string v31, "cmake.org"

    const-string v32, "ffmpeg.org"

    const-string v33, "sqlite.org"

    const-string v34, "huggingface.co"

    const-string v35, "explainshell.com"

    const-string v36, "tldr.inbrowser.app"

    const-string v37, "console.groq.com"

    const-string v38, "groq.com"



    const-string v39, "openrouter.ai"

    const-string v40, "platform.openai.com"

    const-string v41, "console.anthropic.com"

    const-string v42, "mistral.ai"

    const-string v43, "cerebras.ai"

    const-string v44, "nvidia.com"

    const-string v45, "accrescent.app"

    const-string v46, "acm.org"

    const-string v47, "alpinelinux.org"

    const-string v48, "appgallery.huawei.com"

    const-string v49, "archive.org"

    const-string v50, "arxiv.org"

    const-string v51, "brave.com"

    const-string v52, "chromium.org"

    const-string v53, "coursera.org"

    const-string v54, "cs.android.com"

    const-string v55, "cs50.harvard.edu"

    const-string v56, "duckduckgo.com"

    const-string v57, "edx.org"

    const-string v58, "en.aptoide.com"

    const-string v59, "en.uptodown.com"

    const-string v60, "fedoraproject.org"

    const-string v61, "freecodecamp.org"

    const-string v62, "fsf.org"

    const-string v63, "galaxystore.samsung.com"

    const-string v64, "gimp.org"

    const-string v65, "git-scm.com"

    const-string v66, "google.com"

    const-string v67, "grapheneos.org"

    const-string v68, "gutenberg.org"

    const-string v69, "home.unicode.org"

    const-string v70, "ieee.org"

    const-string v71, "ietf.org"

    const-string v72, "iso.org"

    const-string v73, "joinmastodon.org"

    const-string v74, "khanacademy.org"

    const-string v75, "kotlinlang.org"

    const-string v76, "libreoffice.org"

    const-string v77, "lineageos.org"

    const-string v78, "linuxfoundation.org"

    const-string v79, "llvm.org"

    const-string v80, "lobste.rs"

    const-string v81, "mail.google.com"

    const-string v82, "microsoft.com"

    const-string v83, "mongodb.com"

    const-string v84, "mysql.com"

    const-string v85, "ocw.mit.edu"

    const-string v86, "ollama.com"

    const-string v87, "online.stanford.edu"

    const-string v88, "onlyoffice.com"

    const-string v89, "open.edu"

    const-string v90, "opensource.org"

    const-string v91, "openstreetmap.org"

    const-string v92, "oracle.com"

    const-string v93, "postgresql.org"

    const-string v94, "proton.me"

    const-string v95, "pytorch.org"

    const-string v96, "qwen.ai"

    const-string v97, "redis.io"

    const-string v98, "riscv.org"

    const-string v99, "scholar.google.com"

    const-string v100, "semanticscholar.org"

    const-string v101, "shizuku.rikka.app"

    const-string v102, "signal.org"

    const-string v103, "telegram.org"

    const-string v104, "tldr.sh"

    const-string v105, "torproject.org"

    const-string v106, "ubuntu.com"

    const-string v107, "videolan.org"

    const-string v110, "x.com"

    const-string v111, "xda-developers.com"

    filled-new-array/range {v3 .. v111}, [Ljava/lang/String;

    move-result-object v3

    const/4 v4, 0x0

    :goto_0
    const/16 v5, 0x6f

    if-ge v4, v5, :cond_8

    aget-object v5, v3, v4

    invoke-virtual {v2, v5}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v6

    if-nez v6, :cond_7

    new-instance v6, Ljava/lang/StringBuilder;

    const-string v7, "."

    invoke-direct {v6, v7}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v6, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v6}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v5

    invoke-virtual {v2, v5}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v5

    if-eqz v5, :cond_6

    goto :goto_1

    :cond_6
    add-int/lit8 v4, v4, 0x1

    goto :goto_0

    :cond_7
    :goto_1
    iget-object v2, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v3, Lcom/meridian/shell/U;

    invoke-direct {v3, v0, v1}, Lcom/meridian/shell/U;-><init>(Lcom/meridian/shell/MainActivity$Deck;Ljava/lang/String;)V

    invoke-virtual {v2, v3}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    :catch_0
    :cond_8
    :goto_2
    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 5550-5569 (openApp)
.method public openApp(Ljava/lang/String;)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    if-nez p1, :cond_0

    return-void

    :cond_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v1, Lcom/meridian/shell/O;

    invoke-direct {v1, p0, p1}, Lcom/meridian/shell/O;-><init>(Lcom/meridian/shell/MainActivity$Deck;Ljava/lang/String;)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 5571-5601 (openDeviceSettings)
.method public openDeviceSettings(Ljava/lang/String;)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    const-string v0, "developer"

    invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result p1

    if-eqz p1, :cond_0

    const-string p1, "android.settings.APPLICATION_DEVELOPMENT_SETTINGS"

    goto :goto_0

    :cond_0
    const-string p1, "android.settings.SETTINGS"

    :goto_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v1, Lcom/meridian/shell/T;

    invoke-direct {v1, p0, p1}, Lcom/meridian/shell/T;-><init>(Lcom/meridian/shell/MainActivity$Deck;Ljava/lang/String;)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method
