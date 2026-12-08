# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/a0.smali, whole file (lines 1-87)
.class public final Lcom/meridian/shell/a0;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field public final synthetic a:Lcom/meridian/shell/MainActivity$Deck;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/MainActivity$Deck;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/a0;->a:Lcom/meridian/shell/MainActivity$Deck;

    return-void
.end method


# virtual methods
.method public final run()V
    .locals 4

    iget-object v0, p0, Lcom/meridian/shell/a0;->a:Lcom/meridian/shell/MainActivity$Deck;

    iget-object v1, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    const/4 v2, 0x1

    iput-boolean v2, v1, Lcom/meridian/shell/MainActivity;->s:Z

    iget-boolean v3, v1, Lcom/meridian/shell/MainActivity;->u:Z

    if-nez v3, :cond_0

    return-void

    :cond_0
    const-string v3, "android.permission.RECORD_AUDIO"

    invoke-virtual {v1, v3}, Landroid/content/Context;->checkSelfPermission(Ljava/lang/String;)I

    move-result v1

    if-nez v1, :cond_2

    iget-object v1, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v1}, Lcom/meridian/shell/MainActivity;->u()V

    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-boolean v1, v0, Lcom/meridian/shell/MainActivity;->t:Z

    if-nez v1, :cond_1

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->O()V

    :cond_1
    return-void

    :cond_2
    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-boolean v1, v0, Lcom/meridian/shell/MainActivity;->v:Z

    if-nez v1, :cond_3

    iput-boolean v2, v0, Lcom/meridian/shell/MainActivity;->v:Z

    filled-new-array {v3}, [Ljava/lang/String;

    move-result-object v1

    const/16 v2, 0x400

    invoke-virtual {v0, v1, v2}, Landroid/app/Activity;->requestPermissions([Ljava/lang/String;I)V

    :cond_3
    return-void
.end method
