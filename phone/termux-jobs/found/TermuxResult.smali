# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/TermuxResult.smali, whole file (lines 1-380)
.class public Lcom/meridian/shell/TermuxResult;
.super Landroid/content/BroadcastReceiver;
.source "SourceFile"


# direct methods
.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Landroid/content/BroadcastReceiver;-><init>()V

    return-void
.end method


# virtual methods
.method public onReceive(Landroid/content/Context;Landroid/content/Intent;)V
    .locals 5

    const-string p1, "result"

    invoke-virtual {p2, p1}, Landroid/content/Intent;->getBundleExtra(Ljava/lang/String;)Landroid/os/Bundle;

    move-result-object p1

    if-nez p1, :cond_0

    const-string p1, "com.termux.RUN_COMMAND_RESULT_BUNDLE"

    invoke-virtual {p2, p1}, Landroid/content/Intent;->getBundleExtra(Ljava/lang/String;)Landroid/os/Bundle;

    move-result-object p1

    :cond_0
    const/4 v0, -0x1

    if-eqz p1, :cond_1

    const-string v1, "err"

    invoke-virtual {p1, v1}, Landroid/os/BaseBundle;->containsKey(Ljava/lang/String;)Z

    move-result v1

    if-eqz v1, :cond_1

    const-string v1, "err"

    invoke-virtual {p1, v1, v0}, Landroid/os/BaseBundle;->getInt(Ljava/lang/String;I)I

    move-result v1

    goto :goto_0

    :cond_1
    move v1, v0

    :goto_0
    if-eqz p1, :cond_2

    const-string v2, "errmsg"

    const-string v3, ""

    invoke-virtual {p1, v2, v3}, Landroid/os/BaseBundle;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    goto :goto_1

    :cond_2
    const-string v2, ""

    :goto_1
    if-nez v2, :cond_3

    const-string v2, ""

    :cond_3
    const-string v3, "allow-external-apps"

    invoke-virtual {v2, v3}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v3

    if-eqz v3, :cond_4

    const-string v3, "external"

    goto :goto_2

    :cond_4
    const-string v3, "refused"

    :goto_2
    const-string v4, "ping"

    invoke-virtual {p2, v4, v0}, Landroid/content/Intent;->getIntExtra(Ljava/lang/String;I)I

    move-result v4

    if-ltz v4, :cond_9

    if-eq v1, v0, :cond_5

    invoke-static {v4, v3, v2}, Lcom/meridian/shell/MainActivity;->E(ILjava/lang/String;Ljava/lang/String;)V

    goto :goto_5

    :cond_5
    if-nez p1, :cond_6

    const-string p1, ""

    goto :goto_3

    :cond_6
    const-string p2, "stdout"

    const-string v0, ""

    invoke-virtual {p1, p2, v0}, Landroid/os/BaseBundle;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    :goto_3
    if-eqz p1, :cond_7

    const-string p2, "meridian-link-ok"

    invoke-virtual {p1, p2}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result p2

    if-eqz p2, :cond_7

    const-string p2, "ok"

    goto :goto_4

    :cond_7
    const-string p2, "refused"

    :goto_4
    if-nez p1, :cond_8

    const-string p1, ""

    :cond_8
    invoke-static {v4, p2, p1}, Lcom/meridian/shell/MainActivity;->E(ILjava/lang/String;Ljava/lang/String;)V

    :goto_5
    return-void

    :cond_9
    const-string v4, "gen"

    invoke-virtual {p2, v4, v0}, Landroid/content/Intent;->getIntExtra(Ljava/lang/String;I)I

    move-result p2

    sget v4, Lcom/meridian/shell/MainActivity;->E:I

    if-eq p2, v4, :cond_a

    return-void

    :cond_a
    const-string p2, ""

    const/4 v4, 0x1

    if-eq v1, v0, :cond_c

    invoke-static {v3, v2}, Lcom/meridian/shell/MainActivity;->B(Ljava/lang/String;Ljava/lang/String;)V

    new-instance p1, Ljava/lang/StringBuilder;

    const-string p2, "Termux blocked Parallel before the command started. Tap Fix Termux connection, then run this again."

    invoke-direct {p1, p2}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v2}, Ljava/lang/String;->length()I

    move-result p2

    if-lez p2, :cond_b

    new-instance p2, Ljava/lang/StringBuilder;

    const-string v0, "\n\n"

    invoke-direct {p2, v0}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v2}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object v0

    invoke-virtual {p2, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {p2}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p2

    goto :goto_6

    :cond_b
    const-string p2, ""

    :goto_6
    invoke-virtual {p1, p2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {p1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p2

    move v0, v4

    goto :goto_8

    :cond_c
    if-eqz p1, :cond_11

    const-string p2, "stdout"

    const-string v1, ""

    invoke-virtual {p1, p2, v1}, Landroid/os/BaseBundle;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p2

    const-string v1, "stderr"

    const-string v2, ""

    invoke-virtual {p1, v1, v2}, Landroid/os/BaseBundle;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    if-nez p2, :cond_d

    const-string p2, ""

    :cond_d
    if-eqz v1, :cond_f

    invoke-virtual {v1}, Ljava/lang/String;->length()I

    move-result v2

    if-lez v2, :cond_f

    invoke-virtual {p2}, Ljava/lang/String;->length()I

    move-result v2

    if-lez v2, :cond_e

    const-string v2, "\n"

    invoke-virtual {p2, v2}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p2

    :cond_e
    new-instance v2, Ljava/lang/StringBuilder;

    invoke-direct {v2}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {v2, p2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v2, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v2}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p2

    :cond_f
    const-string v1, "exitCode"

    invoke-virtual {p1, v1}, Landroid/os/BaseBundle;->containsKey(Ljava/lang/String;)Z

    move-result v1

    if-eqz v1, :cond_10

    const-string v1, "exitCode"

    invoke-virtual {p1, v1, v0}, Landroid/os/BaseBundle;->getInt(Ljava/lang/String;I)I

    move-result v0

    goto :goto_7

    :cond_10
    const-string v1, "exit_code"

    invoke-virtual {p1, v1, v0}, Landroid/os/BaseBundle;->getInt(Ljava/lang/String;I)I

    move-result v0

    :goto_7
    invoke-virtual {p2}, Ljava/lang/String;->length()I

    move-result v1

    if-nez v1, :cond_11

    const-string v1, "stdout_original_length"

    const-string v2, "0"

    invoke-virtual {p1, v1, v2}, Landroid/os/BaseBundle;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    invoke-virtual {p1}, Ljava/lang/String;->length()I

    move-result p1

    if-le p1, v4, :cond_11

    sget-object p2, Lcom/meridian/shell/MainActivity;->D:Ljava/lang/String;

    :cond_11
    :goto_8
    sget-object p1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    monitor-enter p1

    :try_start_0
    invoke-static {p2}, Lcom/meridian/shell/MainActivity;->q(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p2

    sput-object p2, Lcom/meridian/shell/MainActivity;->D:Ljava/lang/String;

    sput v0, Lcom/meridian/shell/MainActivity;->F:I

    sput-boolean v4, Lcom/meridian/shell/MainActivity;->G:Z

    invoke-virtual {p1}, Ljava/lang/Object;->notifyAll()V
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    :try_start_1
    sget-object p2, Lcom/meridian/shell/MainActivity;->I:Ljava/net/ServerSocket;

    if-eqz p2, :cond_12

    sget-object p2, Lcom/meridian/shell/MainActivity;->I:Ljava/net/ServerSocket;

    invoke-virtual {p2}, Ljava/net/ServerSocket;->close()V
    :try_end_1
    .catch Ljava/lang/Exception; {:try_start_1 .. :try_end_1} :catch_0
    .catchall {:try_start_1 .. :try_end_1} :catchall_0

    goto :goto_9

    :catchall_0
    move-exception p2

    goto :goto_a

    :catch_0
    :cond_12
    :goto_9
    :try_start_2
    monitor-exit p1

    return-void

    :goto_a
    monitor-exit p1
    :try_end_2
    .catchall {:try_start_2 .. :try_end_2} :catchall_0

    throw p2
.end method
