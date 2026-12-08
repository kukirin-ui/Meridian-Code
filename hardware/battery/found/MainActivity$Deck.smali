# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali lines 1720-1732 (batteryTemp)
.method public batteryTemp()I
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v0}, Lcom/meridian/shell/SysRead;->batteryTemp(Landroid/content/Context;)I

    move-result v0

    return v0
.end method
