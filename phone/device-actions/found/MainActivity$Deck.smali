# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 1964-1997 (clip)
.method public clip(Ljava/lang/String;)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    const-string v1, "clipboard"

    invoke-virtual {v0, v1}, Landroid/content/Context;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v0

    check-cast v0, Landroid/content/ClipboardManager;

    if-eqz v0, :cond_1

    if-nez p1, :cond_0

    goto :goto_0

    :cond_0
    const-string v1, "meridian"

    invoke-static {v1, p1}, Landroid/content/ClipData;->newPlainText(Ljava/lang/CharSequence;Ljava/lang/CharSequence;)Landroid/content/ClipData;

    move-result-object p1

    invoke-virtual {v0, p1}, Landroid/content/ClipboardManager;->setPrimaryClip(Landroid/content/ClipData;)V

    :cond_1
    :goto_0
    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 2102-2116 (haptic)
.method public haptic()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v1, Lcom/meridian/shell/B;

    invoke-direct {v1, p0}, Lcom/meridian/shell/B;-><init>(Lcom/meridian/shell/MainActivity$Deck;)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 3113-3127 (hideKeyboard)
.method public hideKeyboard()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v1, Lcom/meridian/shell/Z;

    invoke-direct {v1, p0}, Lcom/meridian/shell/Z;-><init>(Lcom/meridian/shell/MainActivity$Deck;)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method
