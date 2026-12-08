# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 1999-2028 (entries)
.method public entries(Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->i(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    if-nez p1, :cond_0

    const-string p1, "That path is outside the Termux home, so nothing was done\nexit 1"

    return-object p1

    :cond_0
    const-string v0, "ls -1p --color=never "

    invoke-virtual {v0, p1}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    invoke-direct {p0, p1}, Lcom/meridian/shell/MainActivity$Deck;->run(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 4251-4280 (makeDir)
.method public makeDir(Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->i(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    if-nez p1, :cond_0

    const-string p1, "That path is outside the Termux home, so nothing was done\nexit 1"

    return-object p1

    :cond_0
    const-string v0, "mkdir -p -- "

    invoke-virtual {v0, p1}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    invoke-direct {p0, p1}, Lcom/meridian/shell/MainActivity$Deck;->run(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 6069-6108 (readFile)
.method public readFile(Ljava/lang/String;)Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->i(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    if-nez p1, :cond_0

    const-string p1, "That path is outside the Termux home, so nothing was done\nexit 1"

    return-object p1

    :cond_0
    new-instance v0, Ljava/lang/StringBuilder;

    const-string v1, "f="

    invoke-direct {v0, v1}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v0, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string p1, "; if [ ! -f \"$f\" ]; then echo \'Not a file\'; exit 1; fi; if [ \"$(head -c 4000 \"$f\" | tr -d \'\\000\' | wc -c)\" -ne \"$(head -c 4000 \"$f\" | wc -c)\" ]; then echo \"[binary file, $(wc -c < \"$f\") bytes. Meridian only edits text.]\"; exit 2; fi; s=$(wc -c < \"$f\"); if [ \"$s\" -gt 200000 ]; then head -c 200000 \"$f\"; printf \'\\n[Parallel showed the first 200 KB of %s bytes. Saving is disabled for files this large.]\\n\' \"$s\"; exit 3; fi; cat \"$f\""

    invoke-virtual {v0, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p1

    invoke-direct {p0, p1}, Lcom/meridian/shell/MainActivity$Deck;->run(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 7605-7671 (writeFile)
.method public writeFile(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->i(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    if-nez p1, :cond_0

    const-string p1, "That path is outside the Termux home, so nothing was done\nexit 1"

    return-object p1

    :cond_0
    if-nez p2, :cond_1

    const-string p2, ""

    :cond_1
    sget-object v0, Ljava/nio/charset/StandardCharsets;->UTF_8:Ljava/nio/charset/Charset;

    invoke-virtual {p2, v0}, Ljava/lang/String;->getBytes(Ljava/nio/charset/Charset;)[B

    move-result-object p2

    const/4 v0, 0x2

    invoke-static {p2, v0}, Landroid/util/Base64;->encodeToString([BI)Ljava/lang/String;

    move-result-object p2

    new-instance v0, Ljava/lang/StringBuilder;

    const-string v1, "printf %s "

    invoke-direct {v0, v1}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    iget-object v1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v1}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    invoke-static {p2}, Lcom/meridian/shell/MainActivity;->N(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p2

    invoke-virtual {v0, p2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string p2, " | base64 -d > "

    invoke-virtual {v0, p2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v0, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p1

    invoke-direct {p0, p1}, Lcom/meridian/shell/MainActivity$Deck;->run(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 5989-6003 (pickAttach)
.method public pickAttach(Ljava/lang/String;)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v1, Lcom/meridian/shell/AttachPick;

    invoke-direct {v1, v0, p1}, Lcom/meridian/shell/AttachPick;-><init>(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 342-415 (run)
.method private run(Ljava/lang/String;)Ljava/lang/String;
    .locals 2

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->P()Z

    move-result v0

    if-nez v0, :cond_0

    const-string p1, "Termux is not installed\nexit 1"

    return-object p1

    :cond_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->h(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    if-eqz v0, :cond_1

    const-string p1, "\nexit 1"

    invoke-virtual {v0, p1}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    return-object p1

    :cond_1
    sget-boolean v0, Lcom/meridian/shell/MainActivity;->H:Z

    if-eqz v0, :cond_2

    const-string p1, "A command is already running\nexit 1"

    return-object p1

    :cond_2
    const/4 v0, 0x1

    sput-boolean v0, Lcom/meridian/shell/MainActivity;->H:Z

    const/4 v0, 0x0

    :try_start_0
    iget-object v1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v1, p1}, Lcom/meridian/shell/MainActivity;->c(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)V

    iget-object p1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {p1}, Lcom/meridian/shell/MainActivity;->l(Lcom/meridian/shell/MainActivity;)Ljava/lang/String;

    move-result-object p1
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    sput-boolean v0, Lcom/meridian/shell/MainActivity;->H:Z

    return-object p1

    :catchall_0
    move-exception p1

    sput-boolean v0, Lcom/meridian/shell/MainActivity;->H:Z

    throw p1
.end method
