# Complete

- Kind: service · state: built · after: cloud/platforms, core/secrets, phone/net-switch

src/android: Cloud (window.MeridianCloud, moved unchanged) and CloudGate (Chat's provider content://com.meridian.chat.cloud, moved; it now reads the keys through core/secrets instead of the smali SecretStore by reflection).

OnlinePolicy is the single product-level owner for online-model availability. Both CloudGate and the direct ChatClient Agent path enforce it. ChatClient also receives the shared native network gate; local model endpoints remain available when online models are disabled.
