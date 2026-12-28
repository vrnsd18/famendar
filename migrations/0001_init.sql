-- Household settings, the Google key and the sign-in secret, each as one row.
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE groceries (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, got INTEGER NOT NULL DEFAULT 0);
CREATE TABLE notes (who TEXT PRIMARY KEY, text TEXT NOT NULL, keep INTEGER NOT NULL DEFAULT 0, day TEXT NOT NULL);
CREATE TABLE login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX login_failures_ip ON login_failures (ip, at);
