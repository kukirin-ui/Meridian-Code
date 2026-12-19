DEFAULTS = {"timeout": 30, "retries": 3}


def get(conf, key, default=None):
    return conf.get(key, default)


def timeout(conf):
    return get(conf, "timeout", 0)


def retries(conf):
    return get(conf, "retries", DEFAULTS["retries"])
