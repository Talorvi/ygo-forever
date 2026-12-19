import {integer,sqliteTable,text,index} from "drizzle-orm/sqlite-core";
export const decks=sqliteTable("decks",{
 id:text("id").primaryKey(), owner:text("owner").notNull(), name:text("name").notNull(), list:text("list").notNull(), changed:integer("changed").notNull(),
 study:text("study"), studioOnly:integer("studio_only").notNull().default(0)
},t=>[index("decks_by_user").on(t.owner)]);
export const rooms=sqliteTable("rooms",{
 code:text("code").primaryKey(),host:text("host").notNull(),guest:text("guest"),rev:integer("rev").notNull(),data:text("data").notNull(),expires:integer("expires").notNull()
},t=>[index("rooms_host").on(t.host),index("rooms_guest").on(t.guest),index("rooms_timeout").on(t.expires)]);
export const drafts=sqliteTable("drafts",{
 owner:text("owner").primaryKey(), data:text("data").notNull(), changed:integer("changed").notNull()
});
export const translations=sqliteTable("translations",{
 id:text("id").primaryKey(), lang:text("lang").notNull(), code:integer("code").notNull(),
 source:text("source").notNull(), updated:integer("updated").notNull(), payload:text("payload").notNull()
},t=>[index("translation_lang").on(t.lang,t.updated)]);
