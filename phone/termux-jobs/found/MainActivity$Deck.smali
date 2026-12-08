# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 7144-7233 (startJob)
.method public startJob(Ljava/lang/String;)Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->h(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    if-eqz v0, :cond_0

    return-object v0

    :cond_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->P()Z

    move-result v0

    const/4 v1, 0x1

    if-nez v0, :cond_1

    sget-object v0, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    monitor-enter v0

    :try_start_0
    const-string p1, "Termux is not installed"

    sput-object p1, Lcom/meridian/shell/MainActivity;->D:Ljava/lang/String;

    sput v1, Lcom/meridian/shell/MainActivity;->F:I

    sput-boolean v1, Lcom/meridian/shell/MainActivity;->G:Z

    monitor-exit v0
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    const-string p1, "missing"

    return-object p1

    :catchall_0
    move-exception p1

    :try_start_1
    monitor-exit v0
    :try_end_1
    .catchall {:try_start_1 .. :try_end_1} :catchall_0

    throw p1

    :cond_1
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->x()Z

    move-result v0

    if-nez v0, :cond_2

    const-string p1, "setup"

    return-object p1

    :cond_2
    sget-boolean v0, Lcom/meridian/shell/MainActivity;->H:Z

    if-eqz v0, :cond_3

    const-string p1, "busy"

    return-object p1

    :cond_3
    sput-boolean v1, Lcom/meridian/shell/MainActivity;->H:Z

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->c(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)V

    const-string p1, "ok"

    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 3129-3231 (jobStatus)
.method public jobStatus()Ljava/lang/String;
    .locals 5
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    :try_start_0
    new-instance v0, Lorg/json/JSONObject;

    invoke-direct {v0}, Lorg/json/JSONObject;-><init>()V

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    monitor-enter v1
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :try_start_1
    sget-boolean v2, Lcom/meridian/shell/MainActivity;->G:Z

    sget-object v3, Lcom/meridian/shell/MainActivity;->D:Ljava/lang/String;

    sget v4, Lcom/meridian/shell/MainActivity;->F:I

    monitor-exit v1
    :try_end_1
    .catchall {:try_start_1 .. :try_end_1} :catchall_0

    if-eqz v2, :cond_0

    const/4 v1, 0x0

    :try_start_2
    sput-boolean v1, Lcom/meridian/shell/MainActivity;->H:Z

    :cond_0
    const-string v1, "done"

    invoke-virtual {v0, v1, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;

    invoke-static {v3}, Lcom/meridian/shell/MainActivity;->q(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    if-eqz v2, :cond_1

    const-string v2, "out"

    new-instance v3, Ljava/lang/StringBuilder;

    invoke-direct {v3}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {v3, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v1, "\nexit "

    invoke-virtual {v3, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v3, v4}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    invoke-virtual {v3}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v0, v2, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto :goto_0

    :cond_1
    const-string v2, "out"

    invoke-virtual {v0, v2, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    :goto_0
    const-string v1, "code"

    invoke-virtual {v0, v1, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;I)Lorg/json/JSONObject;

    invoke-virtual {v0}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object v0
    :try_end_2
    .catch Ljava/lang/Exception; {:try_start_2 .. :try_end_2} :catch_0

    return-object v0

    :catchall_0
    move-exception v0

    :try_start_3
    monitor-exit v1
    :try_end_3
    .catchall {:try_start_3 .. :try_end_3} :catchall_0

    :try_start_4
    throw v0
    :try_end_4
    .catch Ljava/lang/Exception; {:try_start_4 .. :try_end_4} :catch_0

    :catch_0
    const-string v0, "{\"done\":true,\"out\":\"status error\",\"code\":1}"

    return-object v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 1791-1946 (cancelJob)
.method public cancelJob()Ljava/lang/String;
    .locals 6
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    monitor-enter v1

    :try_start_0
    sget-boolean v2, Lcom/meridian/shell/MainActivity;->G:Z

    const/4 v3, 0x0

    if-eqz v2, :cond_0

    monitor-exit v1

    move v0, v3

    goto :goto_1

    :catchall_0
    move-exception v0

    goto :goto_4

    :cond_0
    sget v2, Lcom/meridian/shell/MainActivity;->E:I

    monitor-exit v1
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    const-string v4, "p=$(cat \"$HOME/.meridian/pid\" 2>/dev/null) || exit 0; [ -n \"$p\" ] || exit 0; for d in /proc/[0-9]*; do pp=$(awk \'/^PPid:/{print $2}\' \"$d/status\" 2>/dev/null) || continue; [ \"$pp\" = \"$p\" ] && kill -TERM \"$(basename \"$d\")\" 2>/dev/null; done; kill -TERM \"$p\" 2>/dev/null; sleep 1; kill -KILL \"$p\" 2>/dev/null; exit 0"

    const/4 v5, 0x1

    invoke-static {v4, v5}, Lcom/meridian/shell/MainActivity;->Q(Ljava/lang/String;Z)Landroid/content/Intent;

    move-result-object v4

    invoke-virtual {v0, v4}, Lcom/meridian/shell/MainActivity;->K(Landroid/content/Intent;)Z

    move-result v0

    monitor-enter v1

    :try_start_1
    sget v4, Lcom/meridian/shell/MainActivity;->E:I

    if-ne v2, v4, :cond_1

    sget-boolean v2, Lcom/meridian/shell/MainActivity;->G:Z

    if-nez v2, :cond_1

    new-instance v2, Ljava/lang/StringBuilder;

    invoke-direct {v2}, Ljava/lang/StringBuilder;-><init>()V

    sget-object v4, Lcom/meridian/shell/MainActivity;->D:Ljava/lang/String;

    invoke-virtual {v2, v4}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v4, "\n[stopped by you]"

    invoke-virtual {v2, v4}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v2}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v2

    sput-object v2, Lcom/meridian/shell/MainActivity;->D:Ljava/lang/String;

    const/16 v2, 0x82

    sput v2, Lcom/meridian/shell/MainActivity;->F:I

    sput-boolean v5, Lcom/meridian/shell/MainActivity;->G:Z

    sget v2, Lcom/meridian/shell/MainActivity;->E:I

    add-int/2addr v2, v5

    sput v2, Lcom/meridian/shell/MainActivity;->E:I

    invoke-virtual {v1}, Ljava/lang/Object;->notifyAll()V
    :try_end_1
    .catchall {:try_start_1 .. :try_end_1} :catchall_1

    goto :goto_0

    :catchall_1
    move-exception v0

    goto :goto_3

    :cond_1
    :goto_0
    :try_start_2
    sget-object v2, Lcom/meridian/shell/MainActivity;->I:Ljava/net/ServerSocket;

    if-eqz v2, :cond_2

    sget-object v2, Lcom/meridian/shell/MainActivity;->I:Ljava/net/ServerSocket;

    invoke-virtual {v2}, Ljava/net/ServerSocket;->close()V
    :try_end_2
    .catch Ljava/lang/Exception; {:try_start_2 .. :try_end_2} :catch_0
    .catchall {:try_start_2 .. :try_end_2} :catchall_1

    :catch_0
    :cond_2
    :try_start_3
    monitor-exit v1
    :try_end_3
    .catchall {:try_start_3 .. :try_end_3} :catchall_1

    :goto_1
    sput-boolean v3, Lcom/meridian/shell/MainActivity;->H:Z

    if-eqz v0, :cond_3

    const-string v0, "ok"

    goto :goto_2

    :cond_3
    const-string v0, "none"

    :goto_2
    return-object v0

    :goto_3
    :try_start_4
    monitor-exit v1
    :try_end_4
    .catchall {:try_start_4 .. :try_end_4} :catchall_1

    throw v0

    :goto_4
    :try_start_5
    monitor-exit v1
    :try_end_5
    .catchall {:try_start_5 .. :try_end_5} :catchall_0

    throw v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 7382-7515 (termuxCheck)
.method public termuxCheck()Ljava/lang/String;
    .locals 9
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    const/4 v0, 0x1

    iget-object v1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v2, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v1}, Lcom/meridian/shell/MainActivity;->P()Z

    move-result v2

    const-string v3, ""

    if-nez v2, :cond_0

    const-string v0, "missing"

    invoke-virtual {v1, v0, v3}, Lcom/meridian/shell/MainActivity;->M(Ljava/lang/String;Ljava/lang/String;)V

    goto :goto_1

    :cond_0
    invoke-virtual {v1}, Lcom/meridian/shell/MainActivity;->x()Z

    move-result v2

    if-nez v2, :cond_1

    const-string v0, "setup"

    invoke-virtual {v1, v0, v3}, Lcom/meridian/shell/MainActivity;->M(Ljava/lang/String;Ljava/lang/String;)V

    goto :goto_1

    :cond_1
    invoke-virtual {v1}, Lcom/meridian/shell/MainActivity;->w()Z

    move-result v2

    if-nez v2, :cond_2

    const-string v0, "permission"

    invoke-virtual {v1, v0, v3}, Lcom/meridian/shell/MainActivity;->M(Ljava/lang/String;Ljava/lang/String;)V

    goto :goto_1

    :cond_2
    sget v2, Lcom/meridian/shell/MainActivity;->N:I

    add-int/2addr v2, v0

    sput v2, Lcom/meridian/shell/MainActivity;->N:I

    const-string v4, "checking"

    sput-object v4, Lcom/meridian/shell/MainActivity;->L:Ljava/lang/String;

    const-string v5, "echo meridian-link-ok"

    invoke-static {v5, v0}, Lcom/meridian/shell/MainActivity;->Q(Ljava/lang/String;Z)Landroid/content/Intent;

    move-result-object v5

    new-instance v6, Landroid/content/Intent;

    const-class v7, Lcom/meridian/shell/TermuxResult;

    invoke-direct {v6, v1, v7}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V

    const-string v7, "com.meridian.deck.TERMUX_PING"

    invoke-virtual {v6, v7}, Landroid/content/Intent;->setAction(Ljava/lang/String;)Landroid/content/Intent;

    const-string v7, "ping"

    invoke-virtual {v6, v7, v2}, Landroid/content/Intent;->putExtra(Ljava/lang/String;I)Landroid/content/Intent;

    sget v7, Landroid/os/Build$VERSION;->SDK_INT:I

    const/16 v8, 0x1f

    if-lt v7, v8, :cond_3

    const/high16 v7, 0xa000000

    goto :goto_0

    :cond_3
    const/high16 v7, 0x8000000

    :goto_0
    const/16 v8, 0x3de

    invoke-static {v1, v8, v6, v7}, Landroid/app/PendingIntent;->getBroadcast(Landroid/content/Context;ILandroid/content/Intent;I)Landroid/app/PendingIntent;

    move-result-object v6

    const-string v7, "com.termux.RUN_COMMAND_PENDING_INTENT"

    invoke-virtual {v5, v7, v6}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Landroid/os/Parcelable;)Landroid/content/Intent;

    invoke-virtual {v1, v5}, Lcom/meridian/shell/MainActivity;->K(Landroid/content/Intent;)Z

    move-result v5

    if-nez v5, :cond_4

    const-string v0, "asleep"

    invoke-virtual {v1, v0, v3}, Lcom/meridian/shell/MainActivity;->M(Ljava/lang/String;Ljava/lang/String;)V

    goto :goto_1

    :cond_4
    iget-object v3, v1, Lcom/meridian/shell/MainActivity;->r:Landroid/os/Handler;

    new-instance v5, Lcom/meridian/shell/m;

    invoke-direct {v5, v1, v2, v0}, Lcom/meridian/shell/m;-><init>(Lcom/meridian/shell/MainActivity;II)V

    const-wide/16 v0, 0x1f40

    invoke-virtual {v3, v5, v0, v1}, Landroid/os/Handler;->postDelayed(Ljava/lang/Runnable;J)Z

    move-object v0, v4

    :goto_1
    return-object v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 7517-7541 (termuxLinked)
.method public termuxLinked()Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->x()Z

    move-result v0

    if-eqz v0, :cond_0

    const-string v0, "1"

    goto :goto_0

    :cond_0
    const-string v0, "0"

    :goto_0
    return-object v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 1679-1718 (askTermuxPermission)
.method public askTermuxPermission()Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->P()Z

    move-result v0

    if-nez v0, :cond_0

    const-string v0, "missing"

    return-object v0

    :cond_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    const/4 v1, 0x1

    invoke-virtual {v0, v1}, Lcom/meridian/shell/MainActivity;->p(Z)Z

    move-result v0

    if-eqz v0, :cond_1

    const-string v0, "granted"

    goto :goto_0

    :cond_1
    const-string v0, "asked"

    :goto_0
    return-object v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 5975-5987 (openTermux)
.method public openTermux()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->R()V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 5603-5706 (openInTermux)
.method public openInTermux(Ljava/lang/String;)Ljava/lang/String;
    .locals 4
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->P()Z

    move-result v0

    if-nez v0, :cond_0

    const-string p1, "missing"

    return-object p1

    :cond_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0, p1}, Lcom/meridian/shell/MainActivity;->h(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    if-eqz v0, :cond_1

    const-string p1, "refused"

    return-object p1

    :cond_1
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v0}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    const-string v1, ""

    if-nez p1, :cond_2

    move-object p1, v1

    :cond_2
    new-instance v2, Ljava/lang/StringBuilder;

    const-string v3, "mkdir -p \"$HOME/.meridian\"\nprintf -- %s "

    invoke-direct {v2, v3}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-static {p1}, Lcom/meridian/shell/MainActivity;->N(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    invoke-virtual {v2, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string p1, " > \"$HOME/.meridian/open.sh\"\nbash \"$HOME/.meridian/open.sh\"; echo; echo \'[Parallel] Command finished. Press Enter to close.\'; read -r _"

    invoke-virtual {v2, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v2}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p1

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->w()Z

    move-result v2

    const/4 v3, 0x0

    if-nez v2, :cond_3

    invoke-virtual {v0, v3}, Lcom/meridian/shell/MainActivity;->p(Z)Z

    const-string p1, "permission"

    invoke-static {p1, v1}, Lcom/meridian/shell/MainActivity;->B(Ljava/lang/String;Ljava/lang/String;)V

    goto :goto_0

    :cond_3
    invoke-static {p1, v3}, Lcom/meridian/shell/MainActivity;->Q(Ljava/lang/String;Z)Landroid/content/Intent;

    move-result-object p1

    invoke-virtual {v0, p1}, Lcom/meridian/shell/MainActivity;->K(Landroid/content/Intent;)Z

    move-result v3

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->R()V

    :goto_0
    if-eqz v3, :cond_4

    const-string p1, "ok"

    goto :goto_1

    :cond_4
    const-string p1, "asleep"

    :goto_1
    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 4282-4296 (markLinked)
.method public markLinked()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    const/4 v1, 0x1

    invoke-virtual {v0, v1}, Lcom/meridian/shell/MainActivity;->L(Z)V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 7366-7380 (termuxBattery)
.method public termuxBattery()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v1, Lcom/meridian/shell/L;

    invoke-direct {v1, p0}, Lcom/meridian/shell/L;-><init>(Lcom/meridian/shell/MainActivity$Deck;)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method
