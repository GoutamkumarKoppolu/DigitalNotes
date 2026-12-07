import type { Worker } from 'tesseract.js'
import { useApp } from '../../app/store'
import { db } from '../../storage/db'
import { savePage } from '../../storage/repo'

// F-MD-07 / EC-08: local OCR so text in screenshots is searchable. Tesseract runs in a Web
// Worker from self-hosted files (/ocr, copied by vite.config.ts); nothing leaves the device.
// Work is queued per image, shows progress, and can be cancelled.

type Job = { pageId: string; hash: string }

let worker: Promise<Worker> | null = null
let queue: Job[] = []
let running = false
let generation = 0 // bumped by cancel(), so in-flight results are dropped

function getWorker() {
  worker ??= import('tesseract.js').then(({ createWorker }) =>
    createWorker('eng', 1 /* LSTM */, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr/core',
      langPath: '/ocr/lang',
      gzip: true,
      workerBlobURL: false,
    }),
  )
  return worker
}

const setProgress = (done: number, total: number) =>
  useApp.setState({ ocrProgress: total ? { done, total } : undefined })

/** Queue OCR for these images; already-recognised ones are skipped. */
export function recognize(pageId: string, hashes: string[]) {
  queue.push(...hashes.map((hash) => ({ pageId, hash })))
  void drain()
}

/** Queue every image on a page that has no recognised text yet. */
export async function recognizePage(pageId: string) {
  const page = await db.pages.get(pageId)
  if (!page) return
  recognize(
    pageId,
    Object.keys(page.canvas.files).filter((h) => !(h in page.ocr)),
  )
}

export async function cancel() {
  generation++
  queue = []
  const current = worker
  worker = null
  running = false
  setProgress(0, 0)
  if (current) await (await current).terminate()
}

async function drain() {
  if (running) return
  running = true
  const gen = generation
  let done = 0
  try {
    while (queue.length && gen === generation) {
      const total = done + queue.length
      setProgress(done, total)
      const job = queue.shift() as Job
      const [page, asset] = await Promise.all([
        db.pages.get(job.pageId),
        db.assets.get(job.hash),
      ])
      if (page && asset && !(job.hash in page.ocr)) {
        const w = await getWorker()
        const { data } = await w.recognize(
          new Blob([asset.bytes as BlobPart], { type: asset.mimeType }),
        )
        if (gen !== generation) return
        const fresh = await db.pages.get(job.pageId) // merge: other images may have finished meanwhile
        if (fresh)
          await savePage(job.pageId, {
            ocr: { ...fresh.ocr, [job.hash]: data.text.trim() },
          })
      }
      done++
    }
  } catch {
    useApp
      .getState()
      .notify(
        "Couldn't read text in an image. Search still works for notes and text on boards.",
        'error',
      )
  } finally {
    if (gen === generation) {
      running = false
      setProgress(0, 0)
    }
  }
}
