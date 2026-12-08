# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentExecutor.smali, whole file (lines 1-3501)
.class public final Lcom/meridian/shell/agent/AgentExecutor;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/MemberClasses;
    value = {
        Lcom/meridian/shell/agent/AgentExecutor$RoundReply;
    }
.end annotation


# instance fields
.field private final client:Lcom/meridian/shell/ChatClient;

.field private final ctx:Landroid/content/Context;

.field private final local:Lcom/meridian/shell/agent/LocalModelPort;


# direct methods
.method public constructor <init>(Landroid/content/Context;Lcom/meridian/shell/ChatClient;Lcom/meridian/shell/agent/LocalModelPort;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    invoke-virtual {p1}, Landroid/content/Context;->getApplicationContext()Landroid/content/Context;

    move-result-object p1

    iput-object p1, p0, Lcom/meridian/shell/agent/AgentExecutor;->ctx:Landroid/content/Context;

    iput-object p2, p0, Lcom/meridian/shell/agent/AgentExecutor;->client:Lcom/meridian/shell/ChatClient;

    iput-object p3, p0, Lcom/meridian/shell/agent/AgentExecutor;->local:Lcom/meridian/shell/agent/LocalModelPort;

    return-void
.end method

.method private appInstalled(Ljava/lang/String;)Z
    .locals 2

    const/4 v0, 0x0

    :try_start_0
    iget-object v1, p0, Lcom/meridian/shell/agent/AgentExecutor;->ctx:Landroid/content/Context;

    invoke-virtual {v1}, Landroid/content/Context;->getPackageManager()Landroid/content/pm/PackageManager;

    move-result-object v1

    invoke-virtual {v1, p1, v0}, Landroid/content/pm/PackageManager;->getPackageInfo(Ljava/lang/String;I)Landroid/content/pm/PackageInfo;
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    const/4 p1, 0x1

    return p1

    :catch_0
    return v0
.end method

.method private static fail(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 3

    :try_start_0
    new-instance v0, Lorg/json/JSONObject;

    invoke-direct {v0}, Lorg/json/JSONObject;-><init>()V

    const-string v1, "ok"

    const/4 v2, 0x0

    invoke-virtual {v0, v1, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;

    move-result-object v0

    const-string v1, "error"

    invoke-virtual {v0, v1, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    const-string v0, "message"

    invoke-virtual {p0, v0, p1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    invoke-virtual {p0}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object p0
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    return-object p0

    :catch_0
    const-string p0, "{\"ok\":false}"

    return-object p0
.end method

.method private localRound(Lorg/json/JSONArray;Ljava/lang/String;Lorg/json/JSONArray;ZLorg/json/JSONObject;Lcom/meridian/shell/agent/AgentEvents;)Lcom/meridian/shell/agent/AgentExecutor$RoundReply;
    .locals 6

    if-eqz p4, :cond_0

    goto :goto_0

    :cond_0
    new-instance v0, Ljava/lang/StringBuilder;

    invoke-direct {v0}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {v0, p2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-static {p3}, Lcom/meridian/shell/agent/LocalPrompt;->toolBlock(Lorg/json/JSONArray;)Ljava/lang/String;

    move-result-object p2

    invoke-virtual {v0, p2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p2

    :goto_0
    invoke-static {p1, p2}, Lcom/meridian/shell/agent/LocalPrompt;->toChat(Lorg/json/JSONArray;Ljava/lang/String;)Ljava/util/List;

    move-result-object v1

    if-eqz p4, :cond_1

    invoke-static {}, Ljava/util/Collections;->emptyList()Ljava/util/List;

    move-result-object p1

    :goto_1
    move-object v4, p1

    goto :goto_2

    :cond_1
    const-string p1, "</tool_call>"

    invoke-static {p1}, Ljava/util/Collections;->singletonList(Ljava/lang/Object;)Ljava/util/List;

    move-result-object p1

    goto :goto_1

    :goto_2
    const-string p1, "temperature"

    const-wide p2, 0x3fd999999999999aL    # 0.4

    invoke-virtual {p5, p1, p2, p3}, Lorg/json/JSONObject;->optDouble(Ljava/lang/String;D)D

    move-result-wide p1

    double-to-float v3, p1

    iget-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor;->local:Lcom/meridian/shell/agent/LocalModelPort;

    invoke-static {p5}, Lcom/meridian/shell/agent/AgentExecutor;->maxTokens(Lorg/json/JSONObject;)I

    move-result v2

    move-object v5, p6

    invoke-interface/range {v0 .. v5}, Lcom/meridian/shell/agent/LocalModelPort;->generate(Ljava/util/List;IFLjava/util/List;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;

    move-result-object p1

    new-instance p2, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;

    const/4 p3, 0x0

    invoke-direct {p2, p3}, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;-><init>(I)V

    if-nez p1, :cond_2

    const-string p1, ""

    :cond_2
    iput-object p1, p2, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    invoke-static {p2}, Lcom/meridian/shell/agent/AgentExecutor;->recoverTextCalls(Lcom/meridian/shell/agent/AgentExecutor$RoundReply;)V

    return-object p2
.end method

.method private static maxTokens(Lorg/json/JSONObject;)I
    .locals 2

    const-string v0, "maxTokens"

    const/16 v1, 0x300

    invoke-virtual {p0, v0, v1}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result p0

    const/16 v0, 0x800

    invoke-static {v0, p0}, Ljava/lang/Math;->min(II)I

    move-result p0

    const/16 v0, 0x40

    invoke-static {v0, p0}, Ljava/lang/Math;->max(II)I

    move-result p0

    return p0
.end method

.method private static onlineReply(Lorg/json/JSONObject;)Lcom/meridian/shell/agent/AgentExecutor$RoundReply;
    .locals 11

    new-instance v0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;

    const/4 v1, 0x0

    invoke-direct {v0, v1}, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;-><init>(I)V

    const-string v2, "content"

    const-string v3, ""

    invoke-virtual {p0, v2, v3}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    iput-object v2, v0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    const-string v2, "tool_calls"

    invoke-virtual {p0, v2}, Lorg/json/JSONObject;->optJSONArray(Ljava/lang/String;)Lorg/json/JSONArray;

    move-result-object v2

    if-eqz v2, :cond_0

    :goto_0
    invoke-virtual {v2}, Lorg/json/JSONArray;->length()I

    move-result v4

    if-ge v1, v4, :cond_0

    invoke-virtual {v2, v1}, Lorg/json/JSONArray;->getJSONObject(I)Lorg/json/JSONObject;

    move-result-object v4

    iget-object v5, v0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->calls:Ljava/util/List;

    new-instance v6, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;

    new-instance v7, Ljava/lang/StringBuilder;

    const-string v8, "c"

    invoke-direct {v7, v8}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v7, v1}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    invoke-virtual {v7}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v7

    const-string v8, "id"

    invoke-virtual {v4, v8, v7}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v7

    const-string v8, "name"

    invoke-virtual {v4, v8, v3}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v8

    const-string v9, "arguments"

    const-string v10, "{}"

    invoke-virtual {v4, v9, v10}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v4

    invoke-direct {v6, v7, v8, v4}, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    invoke-interface {v5, v6}, Ljava/util/List;->add(Ljava/lang/Object;)Z

    add-int/lit8 v1, v1, 0x1

    goto :goto_0

    :cond_0
    invoke-static {v0}, Lcom/meridian/shell/agent/AgentExecutor;->recoverTextCalls(Lcom/meridian/shell/agent/AgentExecutor$RoundReply;)V

    const-string v1, "usage"

    invoke-virtual {p0, v1}, Lorg/json/JSONObject;->optJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object v1

    if-eqz v1, :cond_1

    const-string v2, "prompt_tokens"

    const-wide/16 v3, 0x0

    invoke-virtual {v1, v2, v3, v4}, Lorg/json/JSONObject;->optLong(Ljava/lang/String;J)J

    move-result-wide v5

    const-string v2, "completion_tokens"

    invoke-virtual {v1, v2, v3, v4}, Lorg/json/JSONObject;->optLong(Ljava/lang/String;J)J

    move-result-wide v2

    add-long/2addr v2, v5

    const-string v4, "total_tokens"

    invoke-virtual {v1, v4, v2, v3}, Lorg/json/JSONObject;->optLong(Ljava/lang/String;J)J

    move-result-wide v1

    iput-wide v1, v0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->tokens:J

    :cond_1
    const-string v1, "costUsd"

    const-wide/16 v2, 0x0

    invoke-virtual {p0, v1, v2, v3}, Lorg/json/JSONObject;->optDouble(Ljava/lang/String;D)D

    move-result-wide v1

    iput-wide v1, v0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->costUsd:D

    return-object v0
.end method

.method private static recoverTextCalls(Lcom/meridian/shell/agent/AgentExecutor$RoundReply;)V
    .locals 2

    iget-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->calls:Ljava/util/List;

    invoke-interface {v0}, Ljava/util/List;->isEmpty()Z

    move-result v0

    if-eqz v0, :cond_1

    iget-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    if-eqz v0, :cond_1

    invoke-virtual {v0}, Ljava/lang/String;->isEmpty()Z

    move-result v0

    if-eqz v0, :cond_0

    goto :goto_0

    :cond_0
    iget-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    invoke-static {v0}, Lcom/meridian/shell/agent/ToolCallXml;->parseToolCallXml(Ljava/lang/String;)Ljava/util/List;

    move-result-object v0

    invoke-interface {v0}, Ljava/util/List;->isEmpty()Z

    move-result v1

    if-nez v1, :cond_1

    iget-object v1, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->calls:Ljava/util/List;

    invoke-interface {v1, v0}, Ljava/util/List;->addAll(Ljava/util/Collection;)Z

    iget-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    invoke-static {v0}, Lcom/meridian/shell/agent/ToolCallXml;->scrubToolBlocks(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    iput-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    :cond_1
    :goto_0
    return-void
.end method

.method public static systemPrompt(ZZ)Ljava/lang/String;
    .locals 1

    if-eqz p1, :cond_0

    const-string p1, "You run fully offline on the phone: you cannot browse the web; say so if asked for live information."

    goto :goto_0

    :cond_0
    const-string p1, "Never invent URLs \u2014 fetch_url only works for user-shared or previously returned links."

    :goto_0
    const-string v0, "You are Meridian Chat, a careful AI agent on the user\'s phone. Use tools when they help. Keep plans short via update_plan. Prefer create_artifact for files instead of pasting huge tables. "

    invoke-virtual {v0, p1}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    if-nez p0, :cond_1

    new-instance p0, Ljava/lang/StringBuilder;

    invoke-direct {p0}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {p0, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string p1, " Follow standard content safety: decline sexual content involving minors, instructions for weapons capable of mass harm, malware or intrusion help, fraud and scams, and content that promotes self-harm or violence; offer a safe alternative when you decline."

    invoke-virtual {p0, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {p0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p1

    :cond_1
    return-object p1
.end method

.method private static toolDef(Ljava/lang/String;)Lorg/json/JSONObject;
    .locals 12

    new-instance v0, Lorg/json/JSONObject;

    invoke-direct {v0}, Lorg/json/JSONObject;-><init>()V

    const-string v1, "type"

    const-string v2, "function"

    invoke-virtual {v0, v1, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    const-string v4, "name"

    invoke-virtual {v3, v4, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    new-instance v4, Lorg/json/JSONObject;

    invoke-direct {v4}, Lorg/json/JSONObject;-><init>()V

    const-string v5, "object"

    invoke-virtual {v4, v1, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v4

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    const-string v6, "properties"

    invoke-virtual {v4, v6, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v4

    invoke-virtual {p0}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    const-string v5, "question"

    const-string v7, "url"

    const-string v8, "description"

    const-string v9, "string"

    const/4 v10, -0x1

    invoke-virtual {p0}, Ljava/lang/String;->hashCode()I

    move-result v11

    sparse-switch v11, :sswitch_data_0

    goto/16 :goto_0

    :sswitch_0
    const-string v11, "get_current_time"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_0

    goto/16 :goto_0

    :cond_0
    const/16 v10, 0x9

    goto/16 :goto_0

    :sswitch_1
    const-string v11, "run_on_parallel"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_1

    goto/16 :goto_0

    :cond_1
    const/16 v10, 0x8

    goto/16 :goto_0

    :sswitch_2
    const-string v11, "nullcloud"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_2

    goto :goto_0

    :cond_2
    const/4 v10, 0x7

    goto :goto_0

    :sswitch_3
    const-string v11, "recall_memories"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_3

    goto :goto_0

    :cond_3
    const/4 v10, 0x6

    goto :goto_0

    :sswitch_4
    const-string v11, "create_artifact"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_4

    goto :goto_0

    :cond_4
    const/4 v10, 0x5

    goto :goto_0

    :sswitch_5
    const-string v11, "update_plan"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_5

    goto :goto_0

    :cond_5
    const/4 v10, 0x4

    goto :goto_0

    :sswitch_6
    const-string v11, "ask_user"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_6

    goto :goto_0

    :cond_6
    const/4 v10, 0x3

    goto :goto_0

    :sswitch_7
    const-string v11, "fetch_url"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_7

    goto :goto_0

    :cond_7
    const/4 v10, 0x2

    goto :goto_0

    :sswitch_8
    const-string v11, "calculate"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_8

    goto :goto_0

    :cond_8
    const/4 v10, 0x1

    goto :goto_0

    :sswitch_9
    const-string v11, "remember_fact"

    invoke-virtual {p0, v11}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v11

    if-nez v11, :cond_9

    goto :goto_0

    :cond_9
    const/4 v10, 0x0

    :goto_0
    packed-switch v10, :pswitch_data_0

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto/16 :goto_1

    :pswitch_0
    const-string p0, "Current local date and time on the phone."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto/16 :goto_1

    :pswitch_1
    const-string p0, "Ask Parallel to preview a shell command on this phone; it runs only after the user taps Run, then returns the exit code and output."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "command"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto/16 :goto_1

    :pswitch_2
    const-string p0, "Ask NullCloud (on-device reader). Use ONLY when the user\'s message explicitly mentions NullCloud. To read a web page use fetch_url instead. The user confirms first."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v6, Lorg/json/JSONObject;

    invoke-direct {v6}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v6, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    new-instance v8, Lorg/json/JSONArray;

    invoke-direct {v8}, Lorg/json/JSONArray;-><init>()V

    const-string v10, "summary"

    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-result-object v8

    const-string v10, "facts"

    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-result-object v8

    const-string v10, "claims"

    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-result-object v8

    const-string v10, "eli5"

    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-result-object v8

    const-string v10, "translate"

    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-result-object v8

    const-string v10, "ask"

    invoke-virtual {v8, v10}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-result-object v8

    const-string v10, "enum"

    invoke-virtual {v6, v10, v8}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    const-string v8, "mode"

    invoke-virtual {p0, v8, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v6, Lorg/json/JSONObject;

    invoke-direct {v6}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v6, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    invoke-virtual {p0, v7, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v6, Lorg/json/JSONObject;

    invoke-direct {v6}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v6, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    const-string v7, "text"

    invoke-virtual {p0, v7, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v6, Lorg/json/JSONObject;

    invoke-direct {v6}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v6, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    invoke-virtual {p0, v5, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "lang"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto/16 :goto_1

    :pswitch_3
    const-string p0, "Recall on-device memories matching a query."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "query"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto/16 :goto_1

    :pswitch_4
    const-string p0, "Create a PDF, DOCX, or XLSX file from markdown/CSV content."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v5

    const-string v6, "kind"

    invoke-virtual {p0, v6, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v5

    const-string v6, "title"

    invoke-virtual {p0, v6, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "content"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto/16 :goto_1

    :pswitch_5
    const-string p0, "Update the visible step checklist. Plan-only rounds are free up to 3 times."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    const-string v6, "array"

    invoke-virtual {v5, v1, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "steps"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto :goto_1

    :pswitch_6
    const-string p0, "Ask the user a clarifying question."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v6, Lorg/json/JSONObject;

    invoke-direct {v6}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v6, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto :goto_1

    :pswitch_7
    const-string p0, "Fetch a permitted http(s) URL and return readable text."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    invoke-virtual {p0, v7, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto :goto_1

    :pswitch_8
    const-string p0, "Evaluate a numeric expression."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "expression"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    goto :goto_1

    :pswitch_9
    const-string p0, "Store a short fact in on-device memory."

    invoke-virtual {v3, v8, p0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v4, v6}, Lorg/json/JSONObject;->getJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object p0

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v5, v1, v9}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    const-string v5, "fact"

    invoke-virtual {p0, v5, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    :goto_1
    const-string p0, "parameters"

    invoke-virtual {v3, p0, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    invoke-virtual {v0, v2, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    return-object v0

    :sswitch_data_0
    .sparse-switch
        -0x6e184722 -> :sswitch_9
        -0x4c82fc9a -> :sswitch_8
        -0x49bbf196 -> :sswitch_7
        -0x2439322f -> :sswitch_6
        -0x222fdf21 -> :sswitch_5
        -0x129f0e4b -> :sswitch_4
        0x614aecd -> :sswitch_3
        0x3e63750e -> :sswitch_2
        0x673b1cb3 -> :sswitch_1
        0x67edc81c -> :sswitch_0
    .end sparse-switch

    :pswitch_data_0
    .packed-switch 0x0
        :pswitch_9
        :pswitch_8
        :pswitch_7
        :pswitch_6
        :pswitch_5
        :pswitch_4
        :pswitch_3
        :pswitch_2
        :pswitch_1
        :pswitch_0
    .end packed-switch
.end method

.method private static toolDefs(Ljava/util/List;)Lorg/json/JSONArray;
    .locals 2
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "(",
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;)",
            "Lorg/json/JSONArray;"
        }
    .end annotation

    new-instance v0, Lorg/json/JSONArray;

    invoke-direct {v0}, Lorg/json/JSONArray;-><init>()V

    invoke-interface {p0}, Ljava/util/List;->iterator()Ljava/util/Iterator;

    move-result-object p0

    :goto_0
    invoke-interface {p0}, Ljava/util/Iterator;->hasNext()Z

    move-result v1

    if-eqz v1, :cond_0

    invoke-interface {p0}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v1

    check-cast v1, Ljava/lang/String;

    invoke-static {v1}, Lcom/meridian/shell/agent/AgentExecutor;->toolDef(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object v1

    invoke-virtual {v0, v1}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    goto :goto_0

    :cond_0
    return-object v0
.end method


# virtual methods
.method public runTurn(Ljava/lang/String;)Ljava/lang/String;
    .locals 1

    .line 1
    sget-object v0, Lcom/meridian/shell/agent/AgentEvents;->NONE:Lcom/meridian/shell/agent/AgentEvents;

    invoke-virtual {p0, p1, v0}, Lcom/meridian/shell/agent/AgentExecutor;->runTurn(Ljava/lang/String;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;

    move-result-object p1

    return-object p1
.end method

.method public runTurn(Ljava/lang/String;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;
    .locals 60

    move-object/from16 v8, p0

    move-object/from16 v0, p2

    .line 2
    const-string v9, "function"

    const-string v10, "fail"

    const-string v11, "online"

    const-string v12, "mode"

    const-string v13, "messages"

    const-string v14, "local"

    const-string v15, "system"

    const-string v7, "role"

    const-string v6, "content"

    const-string v1, "Local model ready: "

    const-string v2, "Local mode paused: "

    :try_start_0
    new-instance v5, Lorg/json/JSONObject;

    if-nez p1, :cond_0

    const-string v3, "{}"

    goto :goto_0

    :catch_0
    move-exception v0

    move-object v7, v8

    move-object/from16 v20, v10

    goto/16 :goto_28

    :cond_0
    move-object/from16 v3, p1

    :goto_0
    invoke-direct {v5, v3}, Lorg/json/JSONObject;-><init>(Ljava/lang/String;)V

    .line 3
    invoke-virtual {v5, v12, v11}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v14, v3}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v4

    .line 4
    invoke-virtual {v5, v14}, Lorg/json/JSONObject;->optJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object v3

    if-nez v3, :cond_1

    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    :goto_1
    move-object/from16 v16, v11

    goto :goto_2

    :cond_1
    invoke-virtual {v5, v14}, Lorg/json/JSONObject;->optJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object v3
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    goto :goto_1

    .line 5
    :goto_2
    const-string v11, ". Let the phone cool down."

    move-object/from16 v17, v14

    const-string v14, "vpnOnly"

    if-nez v4, :cond_2

    move-object/from16 v18, v12

    const/4 v12, 0x0

    .line 6
    :try_start_1
    invoke-virtual {v5, v14, v12}, Lorg/json/JSONObject;->optBoolean(Ljava/lang/String;Z)Z

    move-result v1

    if-eqz v1, :cond_5

    .line 7
    iget-object v1, v8, Lcom/meridian/shell/agent/AgentExecutor;->ctx:Landroid/content/Context;

    invoke-static {v1}, Lcom/meridian/shell/ChatNet;->vpnActive(Landroid/content/Context;)Z

    move-result v1

    if-nez v1, :cond_5

    .line 8
    const-string v0, "vpn-required"

    const-string v1, "Online requires an active VPN. Connect a VPN, switch to Local, or turn off VPN-only."

    invoke-static {v0, v1}, Lcom/meridian/shell/agent/AgentExecutor;->fail(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0

    :cond_2
    move-object/from16 v18, v12

    .line 9
    iget-object v12, v8, Lcom/meridian/shell/agent/AgentExecutor;->local:Lcom/meridian/shell/agent/LocalModelPort;

    if-nez v12, :cond_3

    const-string v0, "local-unavailable"

    const-string v1, "Local engine is not part of this build."

    invoke-static {v0, v1}, Lcom/meridian/shell/agent/AgentExecutor;->fail(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0

    .line 10
    :cond_3
    invoke-interface {v12}, Lcom/meridian/shell/agent/LocalModelPort;->heatReason()Ljava/lang/String;

    move-result-object v12

    if-eqz v12, :cond_4

    .line 11
    const-string v0, "too-hot"

    new-instance v1, Ljava/lang/StringBuilder;

    invoke-direct {v1, v2}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v1, v12}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v1, v11}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-static {v0, v1}, Lcom/meridian/shell/agent/AgentExecutor;->fail(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0

    .line 12
    :cond_4
    const-string v2, "Loading local model\u2026"

    invoke-interface {v0, v2}, Lcom/meridian/shell/agent/AgentEvents;->status(Ljava/lang/String;)V

    .line 13
    iget-object v2, v8, Lcom/meridian/shell/agent/AgentExecutor;->local:Lcom/meridian/shell/agent/LocalModelPort;

    invoke-interface {v2, v3, v0}, Lcom/meridian/shell/agent/LocalModelPort;->prepare(Lorg/json/JSONObject;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;

    move-result-object v2

    .line 14
    new-instance v12, Ljava/lang/StringBuilder;

    invoke-direct {v12, v1}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v12, v2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v12}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-interface {v0, v1}, Lcom/meridian/shell/agent/AgentEvents;->status(Ljava/lang/String;)V

    .line 15
    :cond_5
    const-string v1, "quality"

    const-string v2, "balanced"

    invoke-virtual {v5, v1, v2}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    invoke-static {v1}, Lcom/meridian/shell/agent/AgentQuality;->parse(Ljava/lang/String;)Lcom/meridian/shell/agent/AgentQuality$Mode;

    move-result-object v1

    .line 16
    const-string v2, "stepBudget"

    const/16 v12, 0x10

    invoke-virtual {v5, v2, v12}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v2

    const-string v12, "maxUsdPerTurn"
    :try_end_1
    .catch Ljava/lang/Exception; {:try_start_1 .. :try_end_1} :catch_0

    move-object/from16 v19, v9

    move-object/from16 v20, v10

    const-wide/high16 v9, 0x3fd0000000000000L    # 0.25

    .line 17
    :try_start_2
    invoke-virtual {v5, v12, v9, v10}, Lorg/json/JSONObject;->optDouble(Ljava/lang/String;D)D

    move-result-wide v9

    .line 18
    invoke-static {v1, v2, v9, v10}, Lcom/meridian/shell/agent/AgentQuality;->resolve(Lcom/meridian/shell/agent/AgentQuality$Mode;ID)Lcom/meridian/shell/agent/AgentQuality$Resolved;

    move-result-object v9

    const-wide/16 v21, 0x0

    if-eqz v4, :cond_6

    move-wide/from16 v1, v21

    goto :goto_3

    .line 19
    :cond_6
    iget-wide v1, v9, Lcom/meridian/shell/agent/AgentQuality$Resolved;->minCostCapUsd:D

    :goto_3
    if-nez v4, :cond_7

    .line 20
    iget-object v10, v8, Lcom/meridian/shell/agent/AgentExecutor;->ctx:Landroid/content/Context;

    invoke-static {v10}, Lcom/meridian/shell/agent/AgentTools;->parallelTarget(Landroid/content/Context;)Ljava/lang/String;

    move-result-object v10

    if-eqz v10, :cond_7

    const/4 v10, 0x1

    goto :goto_5

    :catch_1
    move-exception v0

    :goto_4
    move-object v7, v8

    goto/16 :goto_28

    :cond_7
    const/4 v10, 0x0

    :goto_5
    xor-int/lit8 v12, v4, 0x1

    .line 21
    invoke-static {v12, v10}, Lcom/meridian/shell/agent/AgentTurnPolicy;->stableToolList(ZZ)Ljava/util/List;

    move-result-object v10

    .line 22
    const-string v12, "com.meridian.nullcloud"

    invoke-direct {v8, v12}, Lcom/meridian/shell/agent/AgentExecutor;->appInstalled(Ljava/lang/String;)Z

    move-result v12

    if-eqz v12, :cond_8

    const-string v12, "nullcloud"

    invoke-interface {v10, v12}, Ljava/util/List;->add(Ljava/lang/Object;)Z

    .line 23
    :cond_8
    invoke-static {v10}, Lcom/meridian/shell/agent/AgentExecutor;->toolDefs(Ljava/util/List;)Lorg/json/JSONArray;

    move-result-object v12

    .line 24
    invoke-virtual {v5, v13}, Lorg/json/JSONObject;->optJSONArray(Ljava/lang/String;)Lorg/json/JSONArray;

    move-result-object v24

    if-nez v24, :cond_9

    .line 25
    new-instance v24, Lorg/json/JSONArray;

    invoke-direct/range {v24 .. v24}, Lorg/json/JSONArray;-><init>()V

    :cond_9
    move-wide/from16 v26, v1

    move-object/from16 v25, v24

    .line 26
    iget-object v1, v8, Lcom/meridian/shell/agent/AgentExecutor;->ctx:Landroid/content/Context;

    invoke-virtual {v1}, Landroid/content/Context;->getPackageName()Ljava/lang/String;

    move-result-object v1

    const-string v2, ".private"

    invoke-virtual {v1, v2}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v1

    .line 27
    invoke-static {v1, v4}, Lcom/meridian/shell/agent/AgentExecutor;->systemPrompt(ZZ)Ljava/lang/String;

    move-result-object v2

    .line 28
    new-instance v1, Lorg/json/JSONArray;

    invoke-direct {v1}, Lorg/json/JSONArray;-><init>()V

    move-object/from16 v24, v3

    .line 29
    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v3, v7, v15}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    invoke-virtual {v3, v6, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    invoke-virtual {v1, v3}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-object/from16 v28, v2

    const/4 v3, 0x0

    .line 30
    :goto_6
    invoke-virtual/range {v25 .. v25}, Lorg/json/JSONArray;->length()I

    move-result v2

    if-ge v3, v2, :cond_a

    move-object/from16 v2, v25

    move-object/from16 v25, v5

    invoke-virtual {v2, v3}, Lorg/json/JSONArray;->get(I)Ljava/lang/Object;

    move-result-object v5

    invoke-virtual {v1, v5}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    add-int/lit8 v3, v3, 0x1

    move-object/from16 v5, v25

    move-object/from16 v25, v2

    goto :goto_6

    :cond_a
    move-object/from16 v25, v5

    .line 31
    new-instance v2, Ljava/util/ArrayList;

    invoke-direct {v2}, Ljava/util/ArrayList;-><init>()V

    .line 32
    new-instance v3, Ljava/util/ArrayList;

    invoke-direct {v3}, Ljava/util/ArrayList;-><init>()V

    move-object/from16 v29, v13

    const/4 v5, 0x0

    .line 33
    :goto_7
    invoke-virtual {v1}, Lorg/json/JSONArray;->length()I

    move-result v13
    :try_end_2
    .catch Ljava/lang/Exception; {:try_start_2 .. :try_end_2} :catch_1

    move-object/from16 v30, v14

    const-string v14, "user"

    move-object/from16 v31, v12

    const-string v12, ""

    if-ge v5, v13, :cond_d

    .line 34
    :try_start_3
    invoke-virtual {v1, v5}, Lorg/json/JSONArray;->optJSONObject(I)Lorg/json/JSONObject;

    move-result-object v13

    if-nez v13, :cond_b

    move-object/from16 v32, v1

    goto :goto_8

    :cond_b
    move-object/from16 v32, v1

    .line 35
    invoke-virtual {v13, v7}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v14, v1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v1

    if-eqz v1, :cond_c

    .line 36
    invoke-virtual {v13, v6, v12}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    .line 37
    invoke-virtual {v2, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    .line 38
    invoke-static {v1}, Lcom/meridian/shell/agent/FetchAllowlist;->urlsIn(Ljava/lang/String;)Ljava/util/List;

    move-result-object v1

    invoke-virtual {v3, v1}, Ljava/util/ArrayList;->addAll(Ljava/util/Collection;)Z

    :cond_c
    :goto_8
    add-int/lit8 v5, v5, 0x1

    move-object/from16 v14, v30

    move-object/from16 v12, v31

    move-object/from16 v1, v32

    goto :goto_7

    :cond_d
    move-object/from16 v32, v1

    .line 39
    invoke-virtual {v2}, Ljava/util/ArrayList;->isEmpty()Z

    move-result v1

    if-eqz v1, :cond_e

    move-object v13, v12

    goto :goto_9

    :cond_e
    invoke-virtual {v2}, Ljava/util/ArrayList;->size()I

    move-result v1

    const/4 v5, 0x1

    sub-int/2addr v1, v5

    invoke-virtual {v2, v1}, Ljava/util/ArrayList;->get(I)Ljava/lang/Object;

    move-result-object v1

    check-cast v1, Ljava/lang/String;

    move-object v13, v1

    .line 40
    :goto_9
    new-instance v5, Lcom/meridian/shell/agent/FetchAllowlist;

    invoke-direct {v5, v3, v2}, Lcom/meridian/shell/agent/FetchAllowlist;-><init>(Ljava/util/Collection;Ljava/util/Collection;)V

    .line 41
    new-instance v3, Lcom/meridian/shell/agent/AgentPlan;

    invoke-direct {v3}, Lcom/meridian/shell/agent/AgentPlan;-><init>()V

    .line 42
    new-instance v2, Lcom/meridian/shell/agent/WorkLog;

    invoke-direct {v2}, Lcom/meridian/shell/agent/WorkLog;-><init>()V

    .line 43
    new-instance v1, Lcom/meridian/shell/agent/AgentTools;

    move-object/from16 v33, v14

    iget-object v14, v8, Lcom/meridian/shell/agent/AgentExecutor;->ctx:Landroid/content/Context;

    invoke-direct {v1, v14, v5, v3, v2}, Lcom/meridian/shell/agent/AgentTools;-><init>(Landroid/content/Context;Lcom/meridian/shell/agent/FetchAllowlist;Lcom/meridian/shell/agent/AgentPlan;Lcom/meridian/shell/agent/WorkLog;)V

    .line 44
    new-instance v14, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;

    invoke-direct {v14}, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;-><init>()V
    :try_end_3
    .catch Ljava/lang/Exception; {:try_start_3 .. :try_end_3} :catch_1

    const-wide/16 v34, 0x0

    move-object/from16 v36, v1

    move-object/from16 v39, v2

    move-wide/from16 v37, v21

    move-object/from16 v1, v32

    move-object/from16 v32, v13

    const/4 v13, 0x0

    .line 45
    :goto_a
    const-string v2, "openai/gpt-4o-mini"

    move-object/from16 v41, v12

    const-string v12, "openrouter"

    move-object/from16 v42, v12

    const-string v12, "ok"

    move-object/from16 v43, v12

    const-string v12, "model"

    move-object/from16 v44, v12

    const-string v12, "baseUrl"

    move-object/from16 v45, v12

    const-string v12, "provider"

    const/16 v46, 0x0

    move-object/from16 v47, v2

    const/16 v2, 0x28

    if-ge v13, v2, :cond_26

    .line 46
    :try_start_4
    invoke-interface/range {p2 .. p2}, Lcom/meridian/shell/agent/AgentEvents;->cancelled()Z

    move-result v2
    :try_end_4
    .catch Ljava/lang/Exception; {:try_start_4 .. :try_end_4} :catch_4

    const-string v40, "Stopped."

    if-eqz v2, :cond_f

    move-object v5, v0

    move/from16 v48, v4

    move-object v10, v6

    move-object/from16 v6, v25

    move-wide/from16 v56, v34

    move-object/from16 v52, v36

    move-wide/from16 v58, v37

    move-object/from16 v28, v39

    move-object/from16 v1, v40

    move-object/from16 v0, v41

    move-object/from16 v2, v42

    move-object/from16 v4, v45

    :goto_b
    move-object/from16 v40, v47

    move-object/from16 v47, v3

    move-object/from16 v36, v9

    move-object v9, v7

    move-object v7, v14

    move-wide/from16 v13, v26

    goto/16 :goto_1c

    :cond_f
    if-eqz v4, :cond_10

    .line 47
    :try_start_5
    iget-object v2, v8, Lcom/meridian/shell/agent/AgentExecutor;->local:Lcom/meridian/shell/agent/LocalModelPort;

    invoke-interface {v2}, Lcom/meridian/shell/agent/LocalModelPort;->heatReason()Ljava/lang/String;

    move-result-object v2

    if-eqz v2, :cond_10

    .line 48
    new-instance v1, Ljava/lang/StringBuilder;

    invoke-direct {v1}, Ljava/lang/StringBuilder;-><init>()V

    const-string v5, "Stopped: "

    invoke-virtual {v1, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v1, v2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v1, v11}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v46
    :try_end_5
    .catch Ljava/lang/Exception; {:try_start_5 .. :try_end_5} :catch_1

    move-object v5, v0

    move/from16 v48, v4

    move-object v10, v6

    move-object/from16 v6, v25

    move-wide/from16 v56, v34

    move-object/from16 v52, v36

    move-wide/from16 v58, v37

    move-object/from16 v28, v39

    move-object/from16 v0, v41

    move-object/from16 v2, v42

    move-object/from16 v4, v45

    move-object/from16 v1, v46

    goto :goto_b

    :cond_10
    if-eqz v4, :cond_11

    const/16 v2, 0x5dc0

    goto :goto_c

    :cond_11
    const v2, 0x186a0

    .line 49
    :goto_c
    :try_start_6
    invoke-static {v1, v2}, Lcom/meridian/shell/agent/ContextCompactor;->compact(Lorg/json/JSONArray;I)Lorg/json/JSONArray;

    move-result-object v2

    .line 50
    iget v1, v9, Lcom/meridian/shell/agent/AgentQuality$Resolved;->stepBudget:I

    invoke-static {v14, v1, v10}, Lcom/meridian/shell/agent/AgentTurnPolicy;->planRound(Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;ILjava/util/List;)Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;

    move-result-object v1

    move-object/from16 v48, v3

    .line 51
    iget-object v3, v1, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminalDirective:Ljava/lang/String;
    :try_end_6
    .catch Ljava/lang/Exception; {:try_start_6 .. :try_end_6} :catch_4

    if-eqz v3, :cond_12

    .line 52
    :try_start_7
    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v3, v7, v15}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    move-object/from16 v49, v5

    iget-object v5, v1, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminalDirective:Ljava/lang/String;

    invoke-virtual {v3, v6, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    invoke-virtual {v2, v3}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    const/4 v3, 0x1

    .line 53
    iput-boolean v3, v14, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->terminalStarted:Z
    :try_end_7
    .catch Ljava/lang/Exception; {:try_start_7 .. :try_end_7} :catch_1

    goto :goto_d

    :cond_12
    move-object/from16 v49, v5

    .line 54
    :goto_d
    :try_start_8
    iget-boolean v3, v1, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminal:Z
    :try_end_8
    .catch Ljava/lang/Exception; {:try_start_8 .. :try_end_8} :catch_4

    if-eqz v3, :cond_13

    :try_start_9
    const-string v3, "Writing the answer\u2026"
    :try_end_9
    .catch Ljava/lang/Exception; {:try_start_9 .. :try_end_9} :catch_1

    goto :goto_e

    :cond_13
    :try_start_a
    new-instance v3, Ljava/lang/StringBuilder;

    invoke-direct {v3}, Ljava/lang/StringBuilder;-><init>()V

    const-string v5, "Thinking (step "

    invoke-virtual {v3, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    iget v5, v14, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->toolRounds:I

    const/16 v23, 0x1

    add-int/lit8 v5, v5, 0x1

    invoke-virtual {v3, v5}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v5, ")\u2026"

    invoke-virtual {v3, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v3}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v3

    :goto_e
    invoke-interface {v0, v3}, Lcom/meridian/shell/agent/AgentEvents;->status(Ljava/lang/String;)V
    :try_end_a
    .catch Ljava/lang/Exception; {:try_start_a .. :try_end_a} :catch_4

    if-eqz v4, :cond_14

    .line 55
    :try_start_b
    iget-boolean v5, v1, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminal:Z

    move/from16 v51, v13

    move-object/from16 v50, v14

    move-wide/from16 v13, v26

    move-object/from16 v3, v36

    move-object/from16 v26, v11

    move-object v11, v1

    move-object/from16 v1, p0

    move-object/from16 v36, v9

    move-object/from16 v27, v28

    move-object/from16 v28, v39

    move-object/from16 v9, v47

    move-object/from16 v39, v2

    move-object/from16 v52, v3

    move-object/from16 v47, v48

    move-object/from16 v3, v27

    move/from16 v48, v4

    move-object/from16 v4, v31

    move-object/from16 v0, v25

    move-object/from16 v53, v49

    move-object/from16 v54, v6

    move-object/from16 v6, v24

    move-object/from16 v55, v7

    move-object/from16 v7, p2

    invoke-direct/range {v1 .. v7}, Lcom/meridian/shell/agent/AgentExecutor;->localRound(Lorg/json/JSONArray;Ljava/lang/String;Lorg/json/JSONArray;ZLorg/json/JSONObject;Lcom/meridian/shell/agent/AgentEvents;)Lcom/meridian/shell/agent/AgentExecutor$RoundReply;

    move-result-object v1
    :try_end_b
    .catch Ljava/lang/Exception; {:try_start_b .. :try_end_b} :catch_1

    move-object/from16 v25, v0

    move-object v6, v1

    move-object/from16 v1, v20

    move-object/from16 v0, v39

    move-object/from16 v3, v41

    move-object/from16 v2, v42

    move-object/from16 v7, v43

    move-object/from16 v5, v44

    move-object/from16 v4, v45

    goto/16 :goto_10

    :cond_14
    move-object/from16 v54, v6

    move-object/from16 v55, v7

    move/from16 v51, v13

    move-object/from16 v50, v14

    move-object/from16 v0, v25

    move-wide/from16 v13, v26

    move-object/from16 v27, v28

    move-object/from16 v52, v36

    move-object/from16 v28, v39

    move-object/from16 v53, v49

    move-object/from16 v39, v2

    move-object/from16 v36, v9

    move-object/from16 v26, v11

    move-object/from16 v9, v47

    move-object/from16 v47, v48

    move-object v11, v1

    move/from16 v48, v4

    .line 56
    :try_start_c
    new-instance v1, Lorg/json/JSONObject;

    invoke-direct {v1}, Lorg/json/JSONObject;-><init>()V

    move-object/from16 v2, v42

    .line 57
    invoke-virtual {v0, v12, v2}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v1, v12, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v3, v41

    move-object/from16 v4, v45

    .line 58
    invoke-virtual {v0, v4, v3}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v5

    invoke-virtual {v1, v4, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v5, v44

    .line 59
    invoke-virtual {v0, v5, v9}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v6

    invoke-virtual {v1, v5, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v7, v30

    const/4 v6, 0x0

    .line 60
    invoke-virtual {v1, v7, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;

    move-object/from16 v25, v0

    move-object/from16 v6, v29

    move-object/from16 v0, v39

    .line 61
    invoke-virtual {v1, v6, v0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v30, v7

    .line 62
    const-string v7, "tools"

    move-object/from16 v29, v6

    move-object/from16 v6, v31

    invoke-virtual {v1, v7, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 63
    const-string v7, "tool_choice"

    move-object/from16 v31, v6

    iget-boolean v6, v11, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminal:Z
    :try_end_c
    .catch Ljava/lang/Exception; {:try_start_c .. :try_end_c} :catch_4

    if-eqz v6, :cond_15

    :try_start_d
    const-string v6, "none"
    :try_end_d
    .catch Ljava/lang/Exception; {:try_start_d .. :try_end_d} :catch_1

    goto :goto_f

    :cond_15
    :try_start_e
    const-string v6, "auto"

    :goto_f
    invoke-virtual {v1, v7, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 64
    new-instance v6, Lorg/json/JSONObject;

    iget-object v7, v8, Lcom/meridian/shell/agent/AgentExecutor;->client:Lcom/meridian/shell/ChatClient;

    invoke-virtual {v1}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v7, v1}, Lcom/meridian/shell/ChatClient;->completeWithTools(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    invoke-direct {v6, v1}, Lorg/json/JSONObject;-><init>(Ljava/lang/String;)V

    move-object/from16 v7, v43

    const/4 v1, 0x0

    .line 65
    invoke-virtual {v6, v7, v1}, Lorg/json/JSONObject;->optBoolean(Ljava/lang/String;Z)Z

    move-result v39
    :try_end_e
    .catch Ljava/lang/Exception; {:try_start_e .. :try_end_e} :catch_4

    if-nez v39, :cond_16

    .line 66
    :try_start_f
    const-string v0, "error"
    :try_end_f
    .catch Ljava/lang/Exception; {:try_start_f .. :try_end_f} :catch_3

    move-object/from16 v1, v20

    :try_start_10
    invoke-virtual {v6, v0, v1}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    const-string v2, "message"

    const-string v3, "model error"

    invoke-virtual {v6, v2, v3}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    invoke-static {v0, v2}, Lcom/meridian/shell/agent/AgentExecutor;->fail(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0
    :try_end_10
    .catch Ljava/lang/Exception; {:try_start_10 .. :try_end_10} :catch_2

    return-object v0

    :catch_2
    move-exception v0

    move-object/from16 v20, v1

    goto/16 :goto_4

    :catch_3
    move-exception v0

    move-object/from16 v1, v20

    goto/16 :goto_4

    :cond_16
    move-object/from16 v1, v20

    .line 67
    :try_start_11
    invoke-static {v6}, Lcom/meridian/shell/agent/AgentExecutor;->onlineReply(Lorg/json/JSONObject;)Lcom/meridian/shell/agent/AgentExecutor$RoundReply;

    move-result-object v6

    .line 68
    :goto_10
    invoke-interface/range {p2 .. p2}, Lcom/meridian/shell/agent/AgentEvents;->cancelled()Z

    move-result v20
    :try_end_11
    .catch Ljava/lang/Exception; {:try_start_11 .. :try_end_11} :catch_5

    if-eqz v20, :cond_17

    :try_start_12
    iget-object v0, v6, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;
    :try_end_12
    .catch Ljava/lang/Exception; {:try_start_12 .. :try_end_12} :catch_2

    move-object/from16 v20, v1

    move-object/from16 v41, v3

    move-object/from16 v44, v5

    move-object/from16 v43, v7

    move-object/from16 v6, v25

    move-wide/from16 v56, v34

    move-wide/from16 v58, v37

    move-object/from16 v1, v40

    move-object/from16 v7, v50

    move-object/from16 v10, v54

    move-object/from16 v5, p2

    move-object/from16 v40, v9

    move-object/from16 v9, v55

    goto/16 :goto_1c

    :cond_17
    move-object/from16 v20, v1

    .line 69
    :try_start_13
    new-instance v1, Ljava/util/ArrayList;

    invoke-direct {v1}, Ljava/util/ArrayList;-><init>()V

    move-object/from16 v43, v7

    .line 70
    iget-object v7, v6, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->calls:Ljava/util/List;

    invoke-interface {v7}, Ljava/util/List;->iterator()Ljava/util/Iterator;

    move-result-object v7

    :goto_11
    invoke-interface {v7}, Ljava/util/Iterator;->hasNext()Z

    move-result v39
    :try_end_13
    .catch Ljava/lang/Exception; {:try_start_13 .. :try_end_13} :catch_4

    if-eqz v39, :cond_19

    :try_start_14
    invoke-interface {v7}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v39

    move-object/from16 v40, v7

    move-object/from16 v7, v39

    check-cast v7, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;

    move-object/from16 v44, v5

    .line 71
    iget-boolean v5, v11, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminal:Z

    if-nez v5, :cond_18

    iget-object v5, v7, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    invoke-interface {v10, v5}, Ljava/util/List;->contains(Ljava/lang/Object;)Z

    move-result v5

    if-eqz v5, :cond_18

    invoke-virtual {v1, v7}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z
    :try_end_14
    .catch Ljava/lang/Exception; {:try_start_14 .. :try_end_14} :catch_1

    :cond_18
    move-object/from16 v7, v40

    move-object/from16 v5, v44

    goto :goto_11

    :cond_19
    move-object/from16 v44, v5

    .line 72
    :try_start_15
    iget-object v5, v6, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    move-object v7, v9

    move-object/from16 v39, v10

    .line 73
    iget-wide v9, v6, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->tokens:J

    add-long v9, v34, v9

    move-object/from16 v40, v7

    .line 74
    iget-wide v6, v6, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->costUsd:D
    :try_end_15
    .catch Ljava/lang/Exception; {:try_start_15 .. :try_end_15} :catch_4

    add-double v37, v37, v6

    if-nez v48, :cond_1a

    .line 75
    :try_start_16
    invoke-static/range {v37 .. v38}, Ljava/lang/Double;->valueOf(D)Ljava/lang/Double;

    move-result-object v6

    invoke-static {v6, v9, v10, v13, v14}, Lcom/meridian/shell/agent/AgentTurnPolicy;->costCapReached(Ljava/lang/Double;JD)Z

    move-result v6

    if-eqz v6, :cond_1a

    move-object/from16 v7, v50

    const/4 v6, 0x1

    iput-boolean v6, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->costCapped:Z
    :try_end_16
    .catch Ljava/lang/Exception; {:try_start_16 .. :try_end_16} :catch_1

    goto :goto_12

    :cond_1a
    move-object/from16 v7, v50

    .line 76
    :goto_12
    :try_start_17
    invoke-virtual {v1}, Ljava/util/ArrayList;->size()I

    move-result v6

    iget-boolean v11, v11, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminal:Z

    const/16 v23, 0x1

    xor-int/lit8 v11, v11, 0x1

    .line 77
    invoke-static/range {v32 .. v32}, Lcom/meridian/shell/agent/AgentTurnPolicy;->artifactExpected(Ljava/lang/String;)Z

    move-result v34
    :try_end_17
    .catch Ljava/lang/Exception; {:try_start_17 .. :try_end_17} :catch_4

    if-eqz v34, :cond_1b

    move-wide/from16 v34, v9

    :try_start_18
    iget-boolean v9, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->artifactCreated:Z
    :try_end_18
    .catch Ljava/lang/Exception; {:try_start_18 .. :try_end_18} :catch_1

    if-nez v9, :cond_1c

    const/4 v9, 0x1

    goto :goto_13

    :cond_1b
    move-wide/from16 v34, v9

    :cond_1c
    const/4 v9, 0x0

    .line 78
    :goto_13
    :try_start_19
    invoke-static {v7, v5, v6, v11, v9}, Lcom/meridian/shell/agent/AgentTurnPolicy;->afterModel(Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;Ljava/lang/String;IZZ)Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    move-result-object v6

    .line 79
    sget-object v9, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->NUDGE_ONCE:Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    :try_end_19
    .catch Ljava/lang/Exception; {:try_start_19 .. :try_end_19} :catch_4

    if-ne v6, v9, :cond_1e

    const/4 v9, 0x1

    .line 80
    :try_start_1a
    iput-boolean v9, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->nudged:Z

    .line 81
    new-instance v1, Lorg/json/JSONObject;

    invoke-direct {v1}, Lorg/json/JSONObject;-><init>()V

    move-object/from16 v9, v55

    invoke-virtual {v1, v9, v15}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    .line 82
    invoke-static/range {v32 .. v32}, Lcom/meridian/shell/agent/AgentTurnPolicy;->artifactExpected(Ljava/lang/String;)Z

    move-result v2

    if-eqz v2, :cond_1d

    iget-boolean v2, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->artifactCreated:Z

    if-nez v2, :cond_1d

    .line 83
    const-string v2, "The user asked for a file deliverable and none was created. Call create_artifact now with the complete content through the function-calling interface. Do not paste the document into the chat as text \u2014 return it via the tool."

    :goto_14
    move-object/from16 v10, v54

    goto :goto_15

    .line 84
    :cond_1d
    const-string v2, "You described a tool call in prose but did not invoke it. Call the tool now through the function-calling interface. Do not say you will call it \u2014 call it."

    goto :goto_14

    .line 85
    :goto_15
    invoke-virtual {v1, v10, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    invoke-virtual {v0, v1}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;
    :try_end_1a
    .catch Ljava/lang/Exception; {:try_start_1a .. :try_end_1a} :catch_1

    :goto_16
    move-object/from16 v5, p2

    move-object/from16 v41, v3

    move-object/from16 v6, v25

    move-object/from16 v25, v19

    goto/16 :goto_1b

    :cond_1e
    move-object/from16 v10, v54

    move-object/from16 v9, v55

    .line 86
    :try_start_1b
    sget-object v11, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->START_TERMINAL:Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    :try_end_1b
    .catch Ljava/lang/Exception; {:try_start_1b .. :try_end_1b} :catch_4

    if-ne v6, v11, :cond_1f

    const/4 v11, 0x1

    .line 87
    :try_start_1c
    iput-boolean v11, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->terminalStarted:Z
    :try_end_1c
    .catch Ljava/lang/Exception; {:try_start_1c .. :try_end_1c} :catch_1

    goto :goto_16

    .line 88
    :cond_1f
    :try_start_1d
    sget-object v11, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    if-ne v6, v11, :cond_20

    move-object/from16 v41, v3

    move-object v0, v5

    move-object/from16 v6, v25

    move-wide/from16 v56, v34

    move-wide/from16 v58, v37

    move-object/from16 v1, v46

    move-object/from16 v5, p2

    goto/16 :goto_1c

    .line 89
    :cond_20
    new-instance v2, Lorg/json/JSONObject;

    invoke-direct {v2}, Lorg/json/JSONObject;-><init>()V

    .line 90
    const-string v4, "assistant"

    invoke-virtual {v2, v9, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 91
    invoke-virtual {v2, v10, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 92
    new-instance v4, Lorg/json/JSONArray;

    invoke-direct {v4}, Lorg/json/JSONArray;-><init>()V

    .line 93
    invoke-virtual {v1}, Ljava/util/ArrayList;->iterator()Ljava/util/Iterator;

    move-result-object v5

    :goto_17
    invoke-interface {v5}, Ljava/util/Iterator;->hasNext()Z

    move-result v6
    :try_end_1d
    .catch Ljava/lang/Exception; {:try_start_1d .. :try_end_1d} :catch_4

    const-string v11, "name"

    if-eqz v6, :cond_21

    :try_start_1e
    invoke-interface {v5}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v6

    check-cast v6, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;

    .line 94
    new-instance v12, Lorg/json/JSONObject;

    invoke-direct {v12}, Lorg/json/JSONObject;-><init>()V

    move-object/from16 v40, v5

    const-string v5, "id"

    move-object/from16 v41, v3

    iget-object v3, v6, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->id:Ljava/lang/String;

    invoke-virtual {v12, v5, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    const-string v5, "type"

    move-object/from16 v12, v19

    invoke-virtual {v3, v5, v12}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    new-instance v5, Lorg/json/JSONObject;

    invoke-direct {v5}, Lorg/json/JSONObject;-><init>()V

    iget-object v8, v6, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    .line 95
    invoke-virtual {v5, v11, v8}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v5

    const-string v8, "arguments"

    iget-object v6, v6, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->arguments:Ljava/lang/String;

    invoke-virtual {v5, v8, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v5

    invoke-virtual {v3, v12, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    .line 96
    invoke-virtual {v4, v3}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-object/from16 v8, p0

    move-object/from16 v19, v12

    move-object/from16 v5, v40

    move-object/from16 v3, v41

    goto :goto_17

    :catch_4
    move-exception v0

    :goto_18
    move-object/from16 v7, p0

    goto/16 :goto_28

    :cond_21
    move-object/from16 v41, v3

    move-object/from16 v12, v19

    .line 97
    const-string v3, "tool_calls"

    invoke-virtual {v2, v3, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 98
    invoke-virtual {v0, v2}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    .line 99
    new-instance v2, Ljava/util/ArrayList;

    invoke-direct {v2}, Ljava/util/ArrayList;-><init>()V

    .line 100
    invoke-virtual {v1}, Ljava/util/ArrayList;->iterator()Ljava/util/Iterator;

    move-result-object v1

    :goto_19
    invoke-interface {v1}, Ljava/util/Iterator;->hasNext()Z

    move-result v3

    if-eqz v3, :cond_24

    invoke-interface {v1}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v3

    check-cast v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;

    .line 101
    iget-object v4, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    invoke-virtual {v2, v4}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    .line 102
    new-instance v4, Ljava/lang/StringBuilder;

    invoke-direct {v4}, Ljava/lang/StringBuilder;-><init>()V

    const-string v5, "Running "

    invoke-virtual {v4, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    iget-object v5, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    invoke-virtual {v4, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v5, "\u2026"

    invoke-virtual {v4, v5}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v4}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v4

    move-object/from16 v5, p2

    move-object/from16 v6, v25

    invoke-interface {v5, v4}, Lcom/meridian/shell/agent/AgentEvents;->status(Ljava/lang/String;)V

    .line 103
    iget-object v4, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    iget-object v8, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->arguments:Ljava/lang/String;

    move-object/from16 v19, v1

    move-object/from16 v1, v52

    invoke-virtual {v1, v4, v8}, Lcom/meridian/shell/agent/AgentTools;->run(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v4

    .line 104
    const-string v8, "create_artifact"

    move-object/from16 v25, v12

    iget-object v12, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    invoke-virtual {v8, v12}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v8

    if-eqz v8, :cond_22

    const/4 v8, 0x1

    iput-boolean v8, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->artifactCreated:Z

    .line 105
    :cond_22
    invoke-static {v4}, Lcom/meridian/shell/agent/FetchAllowlist;->urlsIn(Ljava/lang/String;)Ljava/util/List;

    move-result-object v8

    invoke-interface {v8}, Ljava/util/List;->iterator()Ljava/util/Iterator;

    move-result-object v8

    :goto_1a
    invoke-interface {v8}, Ljava/util/Iterator;->hasNext()Z

    move-result v12

    if-eqz v12, :cond_23

    invoke-interface {v8}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v12

    check-cast v12, Ljava/lang/String;

    move-object/from16 v40, v8

    move-object/from16 v8, v53

    invoke-virtual {v8, v12}, Lcom/meridian/shell/agent/FetchAllowlist;->addUrl(Ljava/lang/String;)V

    move-object/from16 v53, v8

    move-object/from16 v8, v40

    goto :goto_1a

    :cond_23
    move-object/from16 v8, v53

    .line 106
    new-instance v12, Lorg/json/JSONObject;

    invoke-direct {v12}, Lorg/json/JSONObject;-><init>()V

    move-object/from16 v53, v8

    const-string v8, "tool"

    invoke-virtual {v12, v9, v8}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v8

    const-string v12, "tool_call_id"

    move-object/from16 v52, v1

    iget-object v1, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->id:Ljava/lang/String;

    invoke-virtual {v8, v12, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    iget-object v3, v3, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    .line 107
    invoke-virtual {v1, v11, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    invoke-virtual {v1, v10, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v1

    .line 108
    invoke-virtual {v0, v1}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    move-object/from16 v1, v19

    move-object/from16 v12, v25

    move-object/from16 v25, v6

    goto/16 :goto_19

    :cond_24
    move-object/from16 v5, p2

    move-object/from16 v6, v25

    move-object/from16 v25, v12

    .line 109
    iget v1, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->freePlanRoundsUsed:I

    invoke-static {v2, v1}, Lcom/meridian/shell/agent/AgentTurnPolicy;->roundCountsTowardBudget(Ljava/util/List;I)Z

    move-result v1

    if-eqz v1, :cond_25

    .line 110
    iget v1, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->toolRounds:I

    const/4 v2, 0x1

    add-int/2addr v1, v2

    iput v1, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->toolRounds:I

    goto :goto_1b

    :cond_25
    const/4 v2, 0x1

    .line 111
    iget v1, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->freePlanRoundsUsed:I

    add-int/2addr v1, v2

    iput v1, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->freePlanRoundsUsed:I
    :try_end_1e
    .catch Ljava/lang/Exception; {:try_start_1e .. :try_end_1e} :catch_4

    :goto_1b
    add-int/lit8 v1, v51, 0x1

    move-object/from16 v8, p0

    move-object/from16 v19, v25

    move-object/from16 v11, v26

    move-object/from16 v12, v41

    move-object/from16 v3, v47

    move/from16 v4, v48

    move-object/from16 v25, v6

    move-object v6, v10

    move-object/from16 v10, v39

    move-object/from16 v39, v28

    move-object/from16 v28, v27

    move-wide/from16 v26, v13

    move v13, v1

    move-object v14, v7

    move-object v7, v9

    move-object/from16 v9, v36

    move-object/from16 v36, v52

    move-object v1, v0

    move-object v0, v5

    move-object/from16 v5, v53

    goto/16 :goto_a

    :catch_5
    move-exception v0

    move-object/from16 v20, v1

    goto/16 :goto_18

    :cond_26
    move-object v5, v0

    move/from16 v48, v4

    move-object v10, v6

    move-object/from16 v6, v25

    move-object/from16 v52, v36

    move-object/from16 v28, v39

    move-object/from16 v2, v42

    move-object/from16 v4, v45

    move-object/from16 v40, v47

    move-object/from16 v47, v3

    move-object/from16 v36, v9

    move-object v9, v7

    move-object v7, v14

    move-wide/from16 v13, v26

    move-wide/from16 v56, v34

    move-wide/from16 v58, v37

    move-object/from16 v0, v41

    move-object/from16 v1, v46

    .line 112
    :goto_1c
    const-string v3, "\n\n"

    if-eqz v1, :cond_2b

    if-eqz v0, :cond_2a

    .line 113
    :try_start_1f
    invoke-virtual {v0}, Ljava/lang/String;->length()I

    move-result v8

    const/4 v11, 0x0

    :goto_1d
    if-ge v11, v8, :cond_28

    invoke-virtual {v0, v11}, Ljava/lang/String;->codePointAt(I)I

    move-result v19

    invoke-static/range {v19 .. v19}, Ljava/lang/Character;->isWhitespace(I)Z

    move-result v25

    if-nez v25, :cond_27

    const/4 v8, 0x0

    goto :goto_1e

    :cond_27
    invoke-static/range {v19 .. v19}, Ljava/lang/Character;->charCount(I)I

    move-result v19

    add-int v11, v19, v11

    goto :goto_1d

    :cond_28
    const/4 v8, 0x1

    :goto_1e
    if-eqz v8, :cond_29

    goto :goto_1f

    .line 114
    :cond_29
    new-instance v8, Ljava/lang/StringBuilder;

    invoke-direct {v8}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {v8, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v8, v3}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v8, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v8}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v0

    goto :goto_20

    :cond_2a
    :goto_1f
    move-object v0, v1

    :cond_2b
    :goto_20
    if-eqz v0, :cond_2e

    .line 115
    invoke-virtual {v0}, Ljava/lang/String;->length()I

    move-result v8

    const/4 v11, 0x0

    :goto_21
    if-ge v11, v8, :cond_2d

    invoke-virtual {v0, v11}, Ljava/lang/String;->codePointAt(I)I

    move-result v19

    invoke-static/range {v19 .. v19}, Ljava/lang/Character;->isWhitespace(I)Z

    move-result v25

    if-nez v25, :cond_2c

    const/4 v8, 0x0

    goto :goto_22

    :cond_2c
    invoke-static/range {v19 .. v19}, Ljava/lang/Character;->charCount(I)I

    move-result v19

    add-int v11, v19, v11

    goto :goto_21

    :cond_2d
    const/4 v8, 0x1

    :goto_22
    if-eqz v8, :cond_2f

    .line 116
    :cond_2e
    const-string v0, "I could not finish that turn. Try again or raise the step budget."

    .line 117
    :cond_2f
    iget-boolean v8, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->costCapped:Z

    if-eqz v8, :cond_30

    cmpl-double v8, v13, v21

    if-lez v8, :cond_30

    .line 118
    new-instance v8, Ljava/lang/StringBuilder;

    invoke-direct {v8}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {v8, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v8, v3}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-static {v13, v14}, Lcom/meridian/shell/agent/AgentTurnPolicy;->costCapNote(D)Ljava/lang/String;

    move-result-object v0

    invoke-virtual {v8, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v8}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v0

    :cond_30
    move-object/from16 v3, v36

    .line 119
    iget-boolean v3, v3, Lcom/meridian/shell/agent/AgentQuality$Resolved;->review:Z

    if-eqz v3, :cond_34

    if-nez v1, :cond_34

    iget-boolean v3, v7, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->costCapped:Z

    if-nez v3, :cond_34

    invoke-virtual {v0}, Ljava/lang/String;->length()I

    move-result v3

    const/16 v7, 0x50

    if-le v3, v7, :cond_34

    .line 120
    const-string v3, "Reviewing\u2026"

    invoke-interface {v5, v3}, Lcom/meridian/shell/agent/AgentEvents;->status(Ljava/lang/String;)V

    .line 121
    const-string v3, "Review the draft answer against the tool results. If it is correct and complete, reply with exactly REVIEW_OK. Otherwise rewrite the full improved answer."

    if-eqz v48, :cond_31

    .line 122
    new-instance v2, Ljava/util/ArrayList;

    invoke-direct {v2}, Ljava/util/ArrayList;-><init>()V

    .line 123
    filled-new-array {v15, v3}, [Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v2, v3}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    .line 124
    new-instance v3, Ljava/lang/StringBuilder;

    invoke-direct {v3}, Ljava/lang/StringBuilder;-><init>()V

    const-string v4, "QUESTION:\n"

    invoke-virtual {v3, v4}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-object/from16 v12, v32

    invoke-virtual {v3, v12}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v4, "\n\nDRAFT:\n"

    invoke-virtual {v3, v4}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v3, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v3}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v3

    move-object/from16 v5, v33

    filled-new-array {v5, v3}, [Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v2, v3}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z
    :try_end_1f
    .catch Ljava/lang/Exception; {:try_start_1f .. :try_end_1f} :catch_4

    move-object/from16 v7, p0

    .line 125
    :try_start_20
    iget-object v3, v7, Lcom/meridian/shell/agent/AgentExecutor;->local:Lcom/meridian/shell/agent/LocalModelPort;

    invoke-static/range {v24 .. v24}, Lcom/meridian/shell/agent/AgentExecutor;->maxTokens(Lorg/json/JSONObject;)I

    move-result v36

    invoke-static {}, Ljava/util/Collections;->emptyList()Ljava/util/List;

    move-result-object v38

    sget-object v39, Lcom/meridian/shell/agent/AgentEvents;->NONE:Lcom/meridian/shell/agent/AgentEvents;

    const v37, 0x3e4ccccd    # 0.2f

    move-object/from16 v34, v3

    move-object/from16 v35, v2

    invoke-interface/range {v34 .. v39}, Lcom/meridian/shell/agent/LocalModelPort;->generate(Ljava/util/List;IFLjava/util/List;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;

    move-result-object v2

    move-object/from16 v3, v43

    goto/16 :goto_24

    :catch_6
    move-exception v0

    goto/16 :goto_28

    :cond_31
    move-object/from16 v7, p0

    move-object/from16 v5, v33

    .line 126
    new-instance v8, Lorg/json/JSONArray;

    invoke-direct {v8}, Lorg/json/JSONArray;-><init>()V

    .line 127
    new-instance v11, Lorg/json/JSONObject;

    invoke-direct {v11}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v11, v9, v15}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v11

    invoke-virtual {v11, v10, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    invoke-virtual {v8, v3}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    .line 128
    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    invoke-virtual {v3, v9, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    new-instance v5, Ljava/lang/StringBuilder;

    invoke-direct {v5}, Ljava/lang/StringBuilder;-><init>()V

    const-string v9, "DRAFT:\n"

    invoke-virtual {v5, v9}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v5, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v5}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v5

    invoke-virtual {v3, v10, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v3

    invoke-virtual {v8, v3}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    .line 129
    new-instance v3, Lorg/json/JSONObject;

    invoke-direct {v3}, Lorg/json/JSONObject;-><init>()V

    .line 130
    invoke-virtual {v6, v12, v2}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    invoke-virtual {v3, v12, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v2, v41

    .line 131
    invoke-virtual {v6, v4, v2}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v5

    invoke-virtual {v3, v4, v5}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v4, v40

    move-object/from16 v5, v44

    .line 132
    invoke-virtual {v6, v5, v4}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v4

    invoke-virtual {v3, v5, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-object/from16 v4, v29

    .line 133
    invoke-virtual {v3, v4, v8}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 134
    new-instance v4, Lorg/json/JSONObject;

    iget-object v5, v7, Lcom/meridian/shell/agent/AgentExecutor;->client:Lcom/meridian/shell/ChatClient;

    invoke-virtual {v3}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v5, v3}, Lcom/meridian/shell/ChatClient;->complete(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v3

    invoke-direct {v4, v3}, Lorg/json/JSONObject;-><init>(Ljava/lang/String;)V

    move-object/from16 v3, v43

    .line 135
    invoke-virtual {v4, v3}, Lorg/json/JSONObject;->optBoolean(Ljava/lang/String;)Z

    move-result v5

    if-eqz v5, :cond_32

    invoke-virtual {v4, v10, v2}, Lorg/json/JSONObject;->optString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v12

    goto :goto_23

    :cond_32
    move-object v12, v2

    :goto_23
    move-object v2, v12

    :goto_24
    if-eqz v2, :cond_33

    .line 136
    invoke-virtual {v2}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object v4

    invoke-virtual {v4}, Ljava/lang/String;->length()I

    move-result v4

    if-lez v4, :cond_33

    invoke-virtual {v2}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object v4

    const-string v5, "REVIEW_OK"

    invoke-virtual {v4, v5}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v4

    if-nez v4, :cond_33

    .line 137
    invoke-virtual {v2}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object v0

    :cond_33
    const/4 v11, 0x1

    goto :goto_25

    :cond_34
    move-object/from16 v7, p0

    move-object/from16 v3, v43

    const/4 v11, 0x0

    .line 138
    :goto_25
    new-instance v2, Lorg/json/JSONObject;

    invoke-direct {v2}, Lorg/json/JSONObject;-><init>()V

    const/4 v4, 0x1

    .line 139
    invoke-virtual {v2, v3, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;

    .line 140
    invoke-virtual {v2, v10, v0}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 141
    const-string v0, "plan"

    invoke-virtual/range {v47 .. v47}, Lcom/meridian/shell/agent/AgentPlan;->toJson()Lorg/json/JSONArray;

    move-result-object v3

    invoke-virtual {v2, v0, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 142
    const-string v0, "workLog"

    invoke-virtual/range {v28 .. v28}, Lcom/meridian/shell/agent/WorkLog;->toJson()Lorg/json/JSONObject;

    move-result-object v3

    invoke-virtual {v2, v0, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 143
    const-string v0, "costUsd"

    move-wide/from16 v3, v58

    invoke-virtual {v2, v0, v3, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;D)Lorg/json/JSONObject;

    .line 144
    const-string v0, "tokens"

    move-wide/from16 v3, v56

    invoke-virtual {v2, v0, v3, v4}, Lorg/json/JSONObject;->put(Ljava/lang/String;J)Lorg/json/JSONObject;

    .line 145
    const-string v0, "artifactPath"

    invoke-virtual/range {v52 .. v52}, Lcom/meridian/shell/agent/AgentTools;->lastArtifactPath()Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v2, v0, v3}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 146
    const-string v0, "reviewed"

    invoke-virtual {v2, v0, v11}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;

    if-eqz v48, :cond_35

    move-object/from16 v11, v17

    :goto_26
    move-object/from16 v0, v18

    goto :goto_27

    :cond_35
    move-object/from16 v11, v16

    goto :goto_26

    .line 147
    :goto_27
    invoke-virtual {v2, v0, v11}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    if-eqz v1, :cond_36

    .line 148
    const-string v0, "stopped"

    invoke-virtual {v2, v0, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    .line 149
    :cond_36
    invoke-virtual {v2}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object v0
    :try_end_20
    .catch Ljava/lang/Exception; {:try_start_20 .. :try_end_20} :catch_6

    return-object v0

    .line 150
    :goto_28
    invoke-virtual {v0}, Ljava/lang/Throwable;->getMessage()Ljava/lang/String;

    move-result-object v1

    if-nez v1, :cond_37

    const-string v0, "agent failed"

    :goto_29
    move-object/from16 v1, v20

    goto :goto_2a

    :cond_37
    invoke-virtual {v0}, Ljava/lang/Throwable;->getMessage()Ljava/lang/String;

    move-result-object v0

    goto :goto_29

    :goto_2a
    invoke-static {v1, v0}, Lcom/meridian/shell/agent/AgentExecutor;->fail(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method
