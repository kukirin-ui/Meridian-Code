# Secrets

the top station: secrets.

- Kind: service · state: planned · after: -

    Secrets      (src/main) Chat's keys from the old shell's SecretStore: slots, AES/GCM blobs in the old format, the
                 page's has/save answers; tested with a software key
    SecretStore  (src/android) the Android Keystore key and the preferences behind it

## What a backup may take

conf/backup.json lists the only files Android Auto Backup and a phone-to-phone transfer may copy from the five apps:
the family's shared look (theme, language, motion, haptics, notices, refresh, VPN-only), Aurora's voice switches and
Gaming's game profiles. tools/gen/genbackup.py writes each app's backup_rules.xml and data_extraction_rules.xml from it and
sets the manifest's backup attributes. Everything else stays on the phone. The page's own storage (Chat's settings
beyond the shared look) is not in a backup, because Android can only take that folder whole, and it holds more than settings.
