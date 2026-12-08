# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 2986-3004 (hfSearch)
.method public hfSearch(Ljava/lang/String;Z)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    new-instance v0, Ljava/lang/Thread;

    new-instance v1, Lcom/meridian/shell/J;

    invoke-direct {v1, p0, p2, p1}, Lcom/meridian/shell/J;-><init>(Lcom/meridian/shell/MainActivity$Deck;ZLjava/lang/String;)V

    const-string p1, "hf-search"

    invoke-direct {v0, v1, p1}, Ljava/lang/Thread;-><init>(Ljava/lang/Runnable;Ljava/lang/String;)V

    invoke-virtual {v0}, Ljava/lang/Thread;->start()V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 2851-2869 (hfFiles)
.method public hfFiles(Ljava/lang/String;Z)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    new-instance v0, Ljava/lang/Thread;

    new-instance v1, Lcom/meridian/shell/K;

    invoke-direct {v1, p0, p2, p1}, Lcom/meridian/shell/K;-><init>(Lcom/meridian/shell/MainActivity$Deck;ZLjava/lang/String;)V

    const-string p1, "hf-files"

    invoke-direct {v0, v1, p1}, Ljava/lang/Thread;-><init>(Ljava/lang/Runnable;Ljava/lang/String;)V

    invoke-virtual {v0}, Ljava/lang/Thread;->start()V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 60-86 (hfDir)
.method private hfDir()Ljava/io/File;
    .locals 4

    new-instance v0, Ljava/io/File;

    iget-object v1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v2, Ljava/io/File;

    invoke-virtual {v1}, Landroid/content/Context;->getNoBackupFilesDir()Ljava/io/File;

    move-result-object v1

    const-string v3, "models"

    invoke-direct {v2, v1, v3}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V

    invoke-virtual {v2}, Ljava/io/File;->mkdirs()Z

    const-string v1, "hf"

    invoke-direct {v0, v2, v1}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V

    invoke-virtual {v0}, Ljava/io/File;->mkdirs()Z

    return-object v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 318-340 (hfNetBlocked)
.method private hfNetBlocked(Z)Z
    .locals 0

    if-eqz p1, :cond_0

    iget-object p1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {p1}, Lcom/meridian/shell/ChatNet;->vpnActive(Landroid/content/Context;)Z

    move-result p1

    if-nez p1, :cond_0

    const/4 p1, 0x1

    goto :goto_0

    :cond_0
    const/4 p1, 0x0

    :goto_0
    return p1
.end method
