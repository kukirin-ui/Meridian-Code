# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 2118-2132 (hasApiKey)
.method public hasApiKey()Z
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v0, v0, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    invoke-virtual {v0}, Lcom/meridian/shell/SecretStore;->hasApiKey()Z

    move-result v0

    return v0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 2134-2164 (hasProviderKey)
.method public hasProviderKey(Ljava/lang/String;)Z
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    invoke-static {p1}, Lcom/meridian/shell/d0;->b(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :cond_0

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v0, v0, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    invoke-virtual {v0, p1}, Lcom/meridian/shell/SecretStore;->hasProviderKey(Ljava/lang/String;)Z

    move-result p1

    if-eqz p1, :cond_0

    const/4 p1, 0x1

    goto :goto_0

    :cond_0
    const/4 p1, 0x0

    :goto_0
    return p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 6232-6282 (saveApiKey)
.method public saveApiKey(Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    :try_start_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v0, v0, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    if-nez p1, :cond_0

    const-string p1, ""

    goto :goto_0

    :cond_0
    invoke-virtual {p1}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object p1

    :goto_0
    invoke-virtual {v0, p1}, Lcom/meridian/shell/SecretStore;->putApiKey(Ljava/lang/String;)V

    iget-object p1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object p1, p1, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    invoke-virtual {p1}, Lcom/meridian/shell/SecretStore;->hasApiKey()Z

    move-result p1

    if-eqz p1, :cond_1

    const-string p1, "saved"

    goto :goto_1

    :cond_1
    const-string p1, "cleared"
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :goto_1
    return-object p1

    :catch_0
    const-string p1, "fail"

    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 6680-6739 (saveProviderKey)
.method public saveProviderKey(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    const-string v0, "fail"

    :try_start_0
    invoke-static {p1}, Lcom/meridian/shell/d0;->b(Ljava/lang/String;)Z

    move-result v1

    if-nez v1, :cond_0

    return-object v0

    :cond_0
    iget-object v1, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v1, v1, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    if-nez p2, :cond_1

    const-string p2, ""

    goto :goto_0

    :cond_1
    invoke-virtual {p2}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object p2

    :goto_0
    invoke-virtual {v1, p1, p2}, Lcom/meridian/shell/SecretStore;->putProviderKey(Ljava/lang/String;Ljava/lang/String;)V

    iget-object p2, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object p2, p2, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    invoke-virtual {p2, p1}, Lcom/meridian/shell/SecretStore;->hasProviderKey(Ljava/lang/String;)Z

    move-result p1

    if-eqz p1, :cond_2

    const-string p1, "saved"

    goto :goto_1

    :cond_2
    const-string p1, "cleared"
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :goto_1
    return-object p1

    :catch_0
    return-object v0
.end method
