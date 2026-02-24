--------------------------------------------------------
--  Fichier créé - mardi-septembre-23-2025   
--------------------------------------------------------
--------------------------------------------------------
--  DDL for Table BLOCKED_USERS
--------------------------------------------------------

  CREATE TABLE "C##CHAT_APP"."BLOCKED_USERS" 
   (	"BLOCK_ID" NUMBER GENERATED ALWAYS AS IDENTITY MINVALUE 1 MAXVALUE 9999999999999999999999999999 INCREMENT BY 1 START WITH 1 CACHE 20 NOORDER  NOCYCLE  NOKEEP  NOSCALE , 
	"USER_ID" NUMBER, 
	"BLOCKED_USER_ID" NUMBER, 
	"BLOCKED_AT" TIMESTAMP (6) DEFAULT SYSTIMESTAMP
   ) SEGMENT CREATION DEFERRED 
  PCTFREE 10 PCTUSED 40 INITRANS 1 MAXTRANS 255 
 NOCOMPRESS LOGGING
  TABLESPACE "USERS" ;
--------------------------------------------------------
--  DDL for Index SYS_C009129
--------------------------------------------------------

  CREATE UNIQUE INDEX "C##CHAT_APP"."SYS_C009129" ON "C##CHAT_APP"."BLOCKED_USERS" ("BLOCK_ID") 
  PCTFREE 10 INITRANS 2 MAXTRANS 255 
  TABLESPACE "USERS" ;
--------------------------------------------------------
--  DDL for Index UNIQUE_BLOCK
--------------------------------------------------------

  CREATE UNIQUE INDEX "C##CHAT_APP"."UNIQUE_BLOCK" ON "C##CHAT_APP"."BLOCKED_USERS" ("USER_ID", "BLOCKED_USER_ID") 
  PCTFREE 10 INITRANS 2 MAXTRANS 255 
  TABLESPACE "USERS" ;
--------------------------------------------------------
--  DDL for Index IDX_BLOCKED_USERS_USER_ID
--------------------------------------------------------

  CREATE INDEX "C##CHAT_APP"."IDX_BLOCKED_USERS_USER_ID" ON "C##CHAT_APP"."BLOCKED_USERS" ("USER_ID") 
  PCTFREE 10 INITRANS 2 MAXTRANS 255 COMPUTE STATISTICS 
  TABLESPACE "USERS" ;
--------------------------------------------------------
--  Constraints for Table BLOCKED_USERS
--------------------------------------------------------

  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" MODIFY ("BLOCK_ID" NOT NULL ENABLE);
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" MODIFY ("USER_ID" NOT NULL ENABLE);
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" MODIFY ("BLOCKED_USER_ID" NOT NULL ENABLE);
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" MODIFY ("BLOCKED_AT" NOT NULL ENABLE);
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" ADD CONSTRAINT "CHK_NO_SELF_BLOCK" CHECK (user_id != blocked_user_id) ENABLE;
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" ADD PRIMARY KEY ("BLOCK_ID")
  USING INDEX PCTFREE 10 INITRANS 2 MAXTRANS 255 
  TABLESPACE "USERS"  ENABLE;
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" ADD CONSTRAINT "UNIQUE_BLOCK" UNIQUE ("USER_ID", "BLOCKED_USER_ID")
  USING INDEX PCTFREE 10 INITRANS 2 MAXTRANS 255 
  TABLESPACE "USERS"  ENABLE;
--------------------------------------------------------
--  Ref Constraints for Table BLOCKED_USERS
--------------------------------------------------------

  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" ADD FOREIGN KEY ("USER_ID")
	  REFERENCES "C##CHAT_APP"."USERS" ("USER_ID") ON DELETE CASCADE ENABLE;
  ALTER TABLE "C##CHAT_APP"."BLOCKED_USERS" ADD FOREIGN KEY ("BLOCKED_USER_ID")
	  REFERENCES "C##CHAT_APP"."USERS" ("USER_ID") ON DELETE CASCADE ENABLE;
