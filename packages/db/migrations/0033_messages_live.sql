-- The Royaume page moves with the server: each new message tells the site. Only the table name travels, never the text.
CREATE TRIGGER messages_live AFTER INSERT ON messages FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
