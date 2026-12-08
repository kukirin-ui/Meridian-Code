# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/e.smali, whole file (lines 1-55)
.class public final Lcom/meridian/shell/e;
.super Landroid/content/BroadcastReceiver;
.source "SourceFile"


# instance fields
.field public final synthetic a:Landroid/app/Activity;

.field public final synthetic b:Lcom/meridian/shell/FamilyPrefs$Link;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/FamilyPrefs$Link;Landroid/app/Activity;)V
    .locals 0

    iput-object p1, p0, Lcom/meridian/shell/e;->b:Lcom/meridian/shell/FamilyPrefs$Link;

    iput-object p2, p0, Lcom/meridian/shell/e;->a:Landroid/app/Activity;

    invoke-direct {p0}, Landroid/content/BroadcastReceiver;-><init>()V

    return-void
.end method


# virtual methods
.method public final onReceive(Landroid/content/Context;Landroid/content/Intent;)V
    .locals 1

    iget-object p1, p0, Lcom/meridian/shell/e;->a:Landroid/app/Activity;

    invoke-virtual {p1}, Landroid/content/Context;->getPackageName()Ljava/lang/String;

    move-result-object p1

    const-string v0, "from"

    invoke-virtual {p2, v0}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p2

    invoke-virtual {p1, p2}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result p1

    if-nez p1, :cond_0

    iget-object p1, p0, Lcom/meridian/shell/e;->b:Lcom/meridian/shell/FamilyPrefs$Link;

    invoke-virtual {p1}, Lcom/meridian/shell/FamilyPrefs$Link;->pull()V

    :cond_0
    return-void
.end method
