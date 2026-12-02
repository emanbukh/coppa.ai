import "server-only";
import { Queue } from "bullmq";
import { getRedis } from "./connection";
import { QUEUE_NAMES, exportJobSchema, knowledgeJobSchema, whatsappJobSchema, type ExportJobData, type KnowledgeJobData, type WhatsAppJobData } from "./jobs";

let exportQueue: Queue<ExportJobData> | null = null;

function getExportQueue(): Queue<ExportJobData> {
  if (!exportQueue) {
    exportQueue = new Queue<ExportJobData>(QUEUE_NAMES.exports, {
      connection: getRedis(),
      defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000, removeOnFail: 5000 },
    });
  }
  return exportQueue;
}

export async function enqueueExport(data: ExportJobData): Promise<void> {
  const parsed = exportJobSchema.parse(data);
  await getExportQueue().add("export", parsed, { jobId: parsed.jobRowId });
}

let knowledgeQueue: Queue<KnowledgeJobData> | null = null;

export async function enqueueKnowledge(data: KnowledgeJobData, jobId: string): Promise<void> {
  const parsed = knowledgeJobSchema.parse(data);
  knowledgeQueue ??= new Queue<KnowledgeJobData>(QUEUE_NAMES.knowledge, {
    connection: getRedis(),
    defaultJobOptions: { attempts: 2, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  // BullMQ ignores re-adds of an existing job id, so callers derive the id from the source's state.
  await knowledgeQueue.add("ingest", parsed, { jobId });
}

let whatsappQueue: Queue<WhatsAppJobData> | null = null;

export async function enqueueWhatsApp(data: WhatsAppJobData): Promise<void> {
  const parsed = whatsappJobSchema.parse(data);
  whatsappQueue ??= new Queue<WhatsAppJobData>(QUEUE_NAMES.whatsapp, {
    connection: getRedis(),
    defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  // Dedup by Evolution API message id to avoid processing the same message twice.
  await whatsappQueue.add("message", parsed, { jobId: parsed.messageId || undefined });
}
