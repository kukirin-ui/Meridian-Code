# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 4734-4811 (u)
.method public final u()V
    .locals 3

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    if-eqz v0, :cond_0

    return-void

    :cond_0
    :try_start_0
    invoke-static {p0}, Landroid/speech/SpeechRecognizer;->isRecognitionAvailable(Landroid/content/Context;)Z

    move-result v0

    if-nez v0, :cond_1

    return-void

    :cond_1
    invoke-static {p0}, Landroid/speech/SpeechRecognizer;->createSpeechRecognizer(Landroid/content/Context;)Landroid/speech/SpeechRecognizer;

    move-result-object v0

    iput-object v0, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    if-nez v0, :cond_2

    return-void

    :cond_2
    new-instance v0, Landroid/content/Intent;

    const-string v1, "android.speech.action.RECOGNIZE_SPEECH"

    invoke-direct {v0, v1}, Landroid/content/Intent;-><init>(Ljava/lang/String;)V

    iput-object v0, p0, Lcom/meridian/shell/MainActivity;->n:Landroid/content/Intent;

    const-string v1, "android.speech.extra.LANGUAGE_MODEL"

    const-string v2, "free_form"

    invoke-virtual {v0, v1, v2}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->n:Landroid/content/Intent;

    const-string v1, "android.speech.extra.PARTIAL_RESULTS"

    const/4 v2, 0x1

    invoke-virtual {v0, v1, v2}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Z)Landroid/content/Intent;

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->n:Landroid/content/Intent;

    const-string v1, "android.speech.extra.MAX_RESULTS"

    invoke-virtual {v0, v1, v2}, Landroid/content/Intent;->putExtra(Ljava/lang/String;I)Landroid/content/Intent;

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    new-instance v1, Lcom/meridian/shell/k;

    invoke-direct {v1, p0}, Lcom/meridian/shell/k;-><init>(Lcom/meridian/shell/MainActivity;)V

    invoke-virtual {v0, v1}, Landroid/speech/SpeechRecognizer;->setRecognitionListener(Landroid/speech/RecognitionListener;)V

    return-void

    :catch_0
    const/4 v0, 0x0

    iput-object v0, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 3643-3702 (O)
.method public final O()V
    .locals 2

    iget-boolean v0, p0, Lcom/meridian/shell/MainActivity;->u:Z

    if-eqz v0, :cond_1

    iget-boolean v0, p0, Lcom/meridian/shell/MainActivity;->s:Z

    if-eqz v0, :cond_1

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    if-eqz v0, :cond_1

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->n:Landroid/content/Intent;

    if-eqz v0, :cond_1

    const-string v0, "android.permission.RECORD_AUDIO"

    invoke-virtual {p0, v0}, Landroid/content/Context;->checkSelfPermission(Ljava/lang/String;)I

    move-result v0

    if-nez v0, :cond_1

    iget-boolean v0, p0, Lcom/meridian/shell/MainActivity;->t:Z

    if-eqz v0, :cond_0

    goto :goto_0

    :cond_0
    :try_start_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->n:Landroid/content/Intent;

    invoke-virtual {v0, v1}, Landroid/speech/SpeechRecognizer;->startListening(Landroid/content/Intent;)V

    const/4 v0, 0x1

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->t:Z
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    goto :goto_0

    :catch_0
    const/4 v0, 0x0

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->t:Z

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->J()V

    :cond_1
    :goto_0
    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 3516-3534 (J)
.method public final J()V
    .locals 5

    iget v0, p0, Lcom/meridian/shell/MainActivity;->w:I

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->r:Landroid/os/Handler;

    new-instance v2, Lcom/meridian/shell/m;

    const/4 v3, 0x0

    invoke-direct {v2, p0, v0, v3}, Lcom/meridian/shell/m;-><init>(Lcom/meridian/shell/MainActivity;II)V

    const-wide/16 v3, 0x2bc

    invoke-virtual {v1, v2, v3, v4}, Landroid/os/Handler;->postDelayed(Ljava/lang/Runnable;J)Z

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 3380-3429 (z)
.method public static z(Ljava/lang/String;)Ljava/lang/String;
    .locals 2

    if-nez p0, :cond_0

    const-string p0, ""

    return-object p0

    :cond_0
    const-string v0, "\\"

    const-string v1, "\\\\"

    invoke-virtual {p0, v0, v1}, Ljava/lang/String;->replace(Ljava/lang/CharSequence;Ljava/lang/CharSequence;)Ljava/lang/String;

    move-result-object p0

    const-string v0, "\'"

    const-string v1, "\\\'"

    invoke-virtual {p0, v0, v1}, Ljava/lang/String;->replace(Ljava/lang/CharSequence;Ljava/lang/CharSequence;)Ljava/lang/String;

    move-result-object p0

    const-string v0, "\n"

    const-string v1, " "

    invoke-virtual {p0, v0, v1}, Ljava/lang/String;->replace(Ljava/lang/CharSequence;Ljava/lang/CharSequence;)Ljava/lang/String;

    move-result-object p0

    const-string v0, "\r"

    invoke-virtual {p0, v0, v1}, Ljava/lang/String;->replace(Ljava/lang/CharSequence;Ljava/lang/CharSequence;)Ljava/lang/String;

    move-result-object p0

    const-string v0, "<"

    const-string v1, "\\u003c"

    invoke-virtual {p0, v0, v1}, Ljava/lang/String;->replace(Ljava/lang/CharSequence;Ljava/lang/CharSequence;)Ljava/lang/String;

    move-result-object p0

    return-object p0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 4316-4355 (onPause)
.method public final onPause()V
    .locals 2

    const/4 v0, 0x0

    sput-object v0, Lcom/meridian/shell/agent/FamilyTools;->host:Landroid/app/Activity;

    iget v0, p0, Lcom/meridian/shell/MainActivity;->w:I

    add-int/lit8 v0, v0, 0x1

    iput v0, p0, Lcom/meridian/shell/MainActivity;->w:I

    const/4 v0, 0x0

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->t:Z

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    if-nez v1, :cond_0

    goto :goto_0

    :cond_0
    :try_start_0
    invoke-virtual {v1}, Landroid/speech/SpeechRecognizer;->cancel()V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :catch_0
    :goto_0
    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->u:Z

    # 2.5.0: the WebView pauses with the app
    invoke-direct {p0}, Lcom/meridian/shell/MainActivity;->mfPause()V

    invoke-super {p0}, Landroid/app/Activity;->onPause()V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 4433-4474 (onResume)
.method public final onResume()V
    .locals 1

    invoke-super {p0}, Landroid/app/Activity;->onResume()V

    # 2.5.0: the WebView resumes with the app
    invoke-direct {p0}, Lcom/meridian/shell/MainActivity;->mfResume()V

    sput-object p0, Lcom/meridian/shell/agent/FamilyTools;->host:Landroid/app/Activity;

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->a:Lcom/meridian/shell/FamilyPrefs$Link;

    if-eqz v0, :cond_0

    invoke-virtual {v0}, Lcom/meridian/shell/FamilyPrefs$Link;->pull()V

    :cond_0
    const/4 v0, 0x1

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->u:Z

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->r()V

    iget-boolean v0, p0, Lcom/meridian/shell/MainActivity;->s:Z

    if-eqz v0, :cond_1

    const-string v0, "android.permission.RECORD_AUDIO"

    invoke-virtual {p0, v0}, Landroid/content/Context;->checkSelfPermission(Ljava/lang/String;)I

    move-result v0

    if-nez v0, :cond_1

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->u()V

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->O()V

    :cond_1
    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 4188-4273 (onDestroy)
.method public final onDestroy()V
    .locals 3

    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->a:Lcom/meridian/shell/FamilyPrefs$Link;

    if-eqz v0, :cond_0

    invoke-virtual {v0}, Lcom/meridian/shell/FamilyPrefs$Link;->close()V

    :cond_0
    const/4 v0, 0x0

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->u:Z

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->s:Z

    iget v1, p0, Lcom/meridian/shell/MainActivity;->w:I

    add-int/lit8 v1, v1, 0x1

    iput v1, p0, Lcom/meridian/shell/MainActivity;->w:I

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    const/4 v2, 0x0

    if-eqz v1, :cond_1

    :try_start_0
    invoke-virtual {v1}, Landroid/speech/SpeechRecognizer;->destroy()V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :catch_0
    iput-object v2, p0, Lcom/meridian/shell/MainActivity;->m:Landroid/speech/SpeechRecognizer;

    :cond_1
    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->o:Landroid/speech/tts/TextToSpeech;

    if-eqz v1, :cond_2

    :try_start_1
    invoke-virtual {v1}, Landroid/speech/tts/TextToSpeech;->stop()I

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->o:Landroid/speech/tts/TextToSpeech;

    invoke-virtual {v1}, Landroid/speech/tts/TextToSpeech;->shutdown()V
    :try_end_1
    .catch Ljava/lang/Exception; {:try_start_1 .. :try_end_1} :catch_1

    :catch_1
    iput-object v2, p0, Lcom/meridian/shell/MainActivity;->o:Landroid/speech/tts/TextToSpeech;

    iput-boolean v0, p0, Lcom/meridian/shell/MainActivity;->p:Z

    :cond_2
    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->z:Lcom/meridian/shell/j;

    if-eqz v0, :cond_4

    :try_start_2
    const-string v0, "connectivity"

    invoke-virtual {p0, v0}, Landroid/content/Context;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v0

    check-cast v0, Landroid/net/ConnectivityManager;

    if-eqz v0, :cond_3

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->z:Lcom/meridian/shell/j;

    invoke-virtual {v0, v1}, Landroid/net/ConnectivityManager;->unregisterNetworkCallback(Landroid/net/ConnectivityManager$NetworkCallback;)V
    :try_end_2
    .catch Ljava/lang/Exception; {:try_start_2 .. :try_end_2} :catch_2

    :catch_2
    :cond_3
    iput-object v2, p0, Lcom/meridian/shell/MainActivity;->z:Lcom/meridian/shell/j;

    :cond_4
    invoke-super {p0}, Landroid/app/Activity;->onDestroy()V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 4357-4431 (onRequestPermissionsResult)
.method public final onRequestPermissionsResult(I[Ljava/lang/String;[I)V
    .locals 0

    invoke-super {p0, p1, p2, p3}, Landroid/app/Activity;->onRequestPermissionsResult(I[Ljava/lang/String;[I)V

    const/4 p2, 0x7

    if-ne p1, p2, :cond_2

    const/4 p1, 0x0

    iput-boolean p1, p0, Lcom/meridian/shell/MainActivity;->y:Z

    iget-boolean p2, p0, Lcom/meridian/shell/MainActivity;->A:Z

    if-eqz p2, :cond_0

    iput-boolean p1, p0, Lcom/meridian/shell/MainActivity;->A:Z

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->R()V

    return-void

    :cond_0
    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->w()Z

    move-result p1

    if-eqz p1, :cond_1

    const-string p1, "unknown"

    goto :goto_0

    :cond_1
    const-string p1, "permission"

    :goto_0
    const-string p2, ""

    invoke-virtual {p0, p1, p2}, Lcom/meridian/shell/MainActivity;->M(Ljava/lang/String;Ljava/lang/String;)V

    return-void

    :cond_2
    const/16 p2, 0x400

    if-eq p1, p2, :cond_3

    return-void

    :cond_3
    iget-boolean p1, p0, Lcom/meridian/shell/MainActivity;->s:Z

    if-eqz p1, :cond_4

    iget-boolean p1, p0, Lcom/meridian/shell/MainActivity;->u:Z

    if-eqz p1, :cond_4

    const-string p1, "android.permission.RECORD_AUDIO"

    invoke-virtual {p0, p1}, Landroid/content/Context;->checkSelfPermission(Ljava/lang/String;)I

    move-result p1

    if-nez p1, :cond_4

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->u()V

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->O()V

    :cond_4
    return-void
.end method
