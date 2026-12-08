# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/d0.smali lines 113-146 (a)
.method public static a(Ljava/lang/String;)Lcom/meridian/shell/c0;
    .locals 4

    sget-object v0, Lcom/meridian/shell/d0;->a:[Lcom/meridian/shell/c0;

    const/4 v1, 0x0

    :goto_0
    const/4 v2, 0x7

    if-ge v1, v2, :cond_1

    aget-object v2, v0, v1

    iget-object v3, v2, Lcom/meridian/shell/c0;->a:Ljava/lang/String;

    invoke-virtual {v3, p0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v3

    if-eqz v3, :cond_0

    return-object v2

    :cond_0
    add-int/lit8 v1, v1, 0x1

    goto :goto_0

    :cond_1
    const/4 p0, 0x0

    return-object p0
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/d0.smali lines 148-178 (b)
.method public static b(Ljava/lang/String;)Z
    .locals 1

    const-string v0, "custom"

    invoke-virtual {v0, p0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v0

    if-nez v0, :cond_1

    invoke-static {p0}, Lcom/meridian/shell/d0;->a(Ljava/lang/String;)Lcom/meridian/shell/c0;

    move-result-object p0

    if-eqz p0, :cond_0

    goto :goto_0

    :cond_0
    const/4 p0, 0x0

    goto :goto_1

    :cond_1
    :goto_0
    const/4 p0, 0x1

    :goto_1
    return p0
.end method
