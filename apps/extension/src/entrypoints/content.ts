import { DriveCrawler } from '../lib/crawler';
import { DriveDOM } from '../lib/drive-dom';
import type { CommandResponse, CrawlerCommand } from '../lib/types';

export default defineContentScript({
  matches: ['https://drive.google.com/*'],
  async main(ctx) {
    const crawler = new DriveCrawler();
    await crawler.init();

    const handleCommand = async (
      cmd: CrawlerCommand,
    ): Promise<CommandResponse> => {
      switch (cmd.type) {
        case 'GET_STATE':
          return { ok: true, state: crawler.getUiState() };
        case 'START':
          crawler.start();
          return { ok: true, state: crawler.getUiState() };
        case 'STOP':
          crawler.stop(false);
          return { ok: true, state: crawler.getUiState() };
        case 'SKIP':
          crawler.skip();
          return { ok: true, state: crawler.getUiState() };
        case 'RESET':
          await crawler.reset();
          return { ok: true, state: crawler.getUiState() };
        case 'RESCAN': {
          const queued = crawler.rescan(cmd.urlOrId);
          return queued
            ? { ok: true, state: crawler.getUiState() }
            : { ok: false, error: 'Invalid Google Drive folder URL or ID.' };
        }
        case 'SET_STRATEGY':
          crawler.setStrategy(cmd.strategy);
          return { ok: true, state: crawler.getUiState() };
        case 'SET_SCROLL':
          crawler.setScroll(cmd.enabled);
          return { ok: true, state: crawler.getUiState() };
        case 'SET_CRAWL':
          crawler.setCrawl(cmd.enabled);
          return { ok: true, state: crawler.getUiState() };
        case 'SET_MEMORY_LIGHT':
          crawler.setMemoryLight(cmd.enabled);
          return { ok: true, state: crawler.getUiState() };
        case 'SET_DELAY':
          crawler.setDelay(cmd.minSec, cmd.maxSec);
          return { ok: true, state: crawler.getUiState() };
        case 'SET_IDLE_LIMIT':
          crawler.setIdleLimit(cmd.seconds);
          return { ok: true, state: crawler.getUiState() };
        case 'QUEUE_REMOVE':
          return crawler.removeFromQueue(cmd.id)
            ? { ok: true, state: crawler.getUiState() }
            : { ok: false, error: 'Folder is no longer in queue.' };
        case 'QUEUE_PRIORITIZE':
          return crawler.prioritizeInQueue(cmd.id)
            ? { ok: true, state: crawler.getUiState() }
            : { ok: false, error: 'Folder is no longer in queue.' };
        case 'NAVIGATE': {
          const ok = await DriveDOM.navigateAndVerify(cmd.url);
          return ok
            ? { ok: true, state: crawler.getUiState() }
            : { ok: false, error: 'Drive router redirected away from target.' };
        }
        case 'EXPORT_CSV': {
          const csv = crawler.exportCSVString({
            includeAncestors: cmd.includeAncestors,
            scope: cmd.scope,
          });
          if (!csv) return { ok: false, error: 'No folder data to export.' };
          return {
            ok: true,
            exportData: {
              filename: cmd.scope
                ? `drive-folders-${cmd.scope}.csv`
                : 'drive-folders.csv',
              mime: 'text/csv;charset=utf-8;',
              content: csv,
            },
          };
        }
        case 'EXPORT_JSON': {
          const json = crawler.exportJSONString({
            includeAncestors: cmd.includeAncestors,
            scope: cmd.scope,
          });
          return {
            ok: true,
            exportData: {
              filename: cmd.scope
                ? `drive-folders-${cmd.scope}.json`
                : 'drive-folders.json',
              mime: 'application/json;charset=utf-8;',
              content: json,
            },
          };
        }
      }
    };

    const onMessage = (
      message: unknown,
      _sender: unknown,
      sendResponse: (res: CommandResponse) => void,
    ) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      handleCommand(message as CrawlerCommand)
        .then(sendResponse)
        .catch((err: unknown) => {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        });

      return true;
    };

    browser.runtime.onMessage.addListener(onMessage);

    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(onMessage);
      crawler.dispose();
    });
  },
});
