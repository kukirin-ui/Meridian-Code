# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 2718-2796 (m)
.method public static m(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;
    .locals 6

    const-string v0, "temperature"

    invoke-virtual {p0}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    :try_start_0
    new-instance v1, Lorg/json/JSONObject;

    if-nez p1, :cond_0

    const-string v2, "{}"

    goto :goto_0

    :cond_0
    move-object v2, p1

    :goto_0
    invoke-direct {v1, v2}, Lorg/json/JSONObject;-><init>(Ljava/lang/String;)V

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->A()La/i;

    move-result-object p0

    const-string v2, "local"

    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    const-string v4, "maxTokens"

    invoke-virtual {p0}, La/i;->d()I

    move-result v5

    invoke-virtual {v3, v4, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;I)Lorg/json/JSONObject;

    move-result-object v3

    iget-object p0, p0, La/i;->a:Landroid/content/SharedPreferences;

    const v4, 0x3ecccccd    # 0.4f

    invoke-interface {p0, v0, v4}, Landroid/content/SharedPreferences;->getFloat(Ljava/lang/String;F)F

    move-result p0

    const/high16 v4, 0x3fc00000    # 1.5f

    invoke-static {v4, p0}, Ljava/lang/Math;->min(FF)F

    move-result p0

    const/4 v4, 0x0

    invoke-static {v4, p0}, Ljava/lang/Math;->max(FF)F

    move-result p0

    float-to-double v4, p0

    invoke-virtual {v3, v0, v4, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;D)Lorg/json/JSONObject;

    move-result-object p0

    invoke-virtual {v1, v2, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v1}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object p1
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :catch_0
    return-object p1
.end method

# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/MainActivity.smali lines 747-797 (a)
.method public static a(Lcom/meridian/shell/MainActivity;)Lcom/meridian/shell/agent/AgentExecutor;
    .locals 4

    monitor-enter p0

    :try_start_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->e:Lcom/meridian/shell/agent/AgentExecutor;

    if-nez v0, :cond_0

    new-instance v0, Lcom/meridian/shell/agent/AgentExecutor;

    iget-object v1, p0, Lcom/meridian/shell/MainActivity;->d:Lcom/meridian/shell/ChatClient;

    new-instance v2, Lcom/meridian/shell/llm/b;

    invoke-virtual {p0}, Lcom/meridian/shell/MainActivity;->A()La/i;

    move-result-object v3

    invoke-direct {v2, p0, v3}, Lcom/meridian/shell/llm/b;-><init>(Lcom/meridian/shell/MainActivity;La/i;)V

    invoke-direct {v0, p0, v1, v2}, Lcom/meridian/shell/agent/AgentExecutor;-><init>(Landroid/content/Context;Lcom/meridian/shell/ChatClient;Lcom/meridian/shell/agent/LocalModelPort;)V

    iput-object v0, p0, Lcom/meridian/shell/MainActivity;->e:Lcom/meridian/shell/agent/AgentExecutor;

    goto :goto_0

    :catchall_0
    move-exception v0

    goto :goto_1

    :cond_0
    :goto_0
    iget-object v0, p0, Lcom/meridian/shell/MainActivity;->e:Lcom/meridian/shell/agent/AgentExecutor;
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    monitor-exit p0

    return-object v0

    :goto_1
    :try_start_1
    monitor-exit p0
    :try_end_1
    .catchall {:try_start_1 .. :try_end_1} :catchall_0

    throw v0
.end method
