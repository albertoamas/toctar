ALTER TABLE "trabajo" ADD COLUMN "recepcion_firma_archivo_id" integer;--> statement-breakpoint
ALTER TABLE "trabajo" ADD COLUMN "recepcion_firma_nombre" text;--> statement-breakpoint
ALTER TABLE "trabajo" ADD COLUMN "recepcion_sin_firma_motivo" text;--> statement-breakpoint
ALTER TABLE "trabajo" ADD CONSTRAINT "trabajo_recepcion_firma_archivo_id_archivo_id_fk" FOREIGN KEY ("recepcion_firma_archivo_id") REFERENCES "public"."archivo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trabajo" ADD CONSTRAINT "trabajo_recepcion_firma_archivo_id_unique" UNIQUE("recepcion_firma_archivo_id");--> statement-breakpoint
ALTER TABLE "trabajo" ADD CONSTRAINT "trabajo_firma_recepcion_con_nombre" CHECK ("trabajo"."recepcion_firma_archivo_id" is null or "trabajo"."recepcion_firma_nombre" is not null);--> statement-breakpoint
ALTER TABLE "trabajo" ADD CONSTRAINT "trabajo_firma_recepcion_o_motivo" CHECK ("trabajo"."recepcion_firma_archivo_id" is null or "trabajo"."recepcion_sin_firma_motivo" is null);