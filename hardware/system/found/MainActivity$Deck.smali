# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 7354-7364 (sysRead)
.method public sysRead(Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    invoke-static {p1}, Lcom/meridian/shell/SysRead;->read(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method
