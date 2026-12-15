-- Removing users from the admin dashboard (already applied to the live project).
-- Users with no history are deleted; users with requests, comments or condition reports are
-- deactivated instead (hidden, cannot sign in) so the old records stay intact.
alter table users add column if not exists is_active boolean not null default true;
