// Modified by David Fernández, 2026. See git history for details.

import * as Comlink from '@/js/comlink';
import ffConfig from '@/ffConfig';
import {
    getMany,
    setMany
} from 'idb-keyval';

const TUNE_INDEX_METADATA_URL = '/nud-meta.json';
const TUNE_INDEX_DATA_URL = '/folkfriend-non-user-data.json';
const TUNE_INDEX_RETRY_MS = 5000;

function isValidMetadata(metadata) {
    return Boolean(metadata && metadata['v']);
}

// The WebAssembly module crashes for good if it is given anything else.
function isValidIndexData(indexData) {
    return Boolean(indexData && indexData.settings && indexData.aliases &&
        Object.keys(indexData.settings).length > 0);
}

class FolkFriendWASMWrapper {
    constructor() {
        this.folkfriendWASM = null;

        this.loadedWASM = new Promise(resolve => {
            this.setLoadedWASM = resolve;
        });
        this.loadedIndex = new Promise(resolve => {
            this.setLoadedIndex = resolve;
        });
        this.loadedSampleRate = new Promise(resolve => {
            this.setLoadedSampleRate = resolve;
        });

        import ('@/wasm/folkfriend.js').then(wasm => {
            this.folkfriendWASM = new wasm.FolkFriendWASM();
            this.setLoadedWASM();
        });
    }

    async version(cb) {
        await this.loadedWASM;
        cb(this.folkfriendWASM.version());
    }

    async onIndexLoad(cb) {
        await this.loadedWASM;
        await this.loadedIndex;
        cb();
    }

    async fetchJSON(url, options) {
        const response = await fetch(url, options);
        if (!response.ok) {
            throw new Error(`${url}: HTTP ${response.status}`);
        }
        return response.json();
    }

    async fetchTuneIndex(fromNetwork) {
        // The service worker answers requests for these files with the copies
        //  it saved when it was installed, which work offline but can be out
        //  of date. It doesn't recognise them with a query string, so adding
        //  one gets the published files.
        const query = fromNetwork ? `?t=${Date.now()}` : '';
        const options = fromNetwork ? {cache: 'no-store'} : {};

        // Metadata first: if a new index is published in between, the data is
        //  newer than its version says and is simply downloaded again.
        const metadata = await this.fetchJSON(`${TUNE_INDEX_METADATA_URL}${query}`, options);
        const indexData = await this.fetchJSON(`${TUNE_INDEX_DATA_URL}${query}`, options);
        if (!isValidMetadata(metadata) || !isValidIndexData(indexData)) {
            throw new Error('The downloaded tune index is not valid');
        }
        return {indexData, metadata};
    }

    async fetchFirstTuneIndex() {
        // There is nothing to search without an index, so keep trying.
        for (;;) {
            try {
                return await this.fetchTuneIndex(false);
            } catch (e) {
                console.warn('Could not get the tune index, trying again', e);
                await new Promise(resolve => setTimeout(resolve, TUNE_INDEX_RETRY_MS));
            }
        }
    }

    async storeTuneIndex({indexData, metadata}) {
        try {
            // Both or neither, so the version always matches the data
            await setMany([
                ['tuneIndex', {indexData}],
                ['tuneIndexMetadata', metadata]
            ]);
        } catch (e) {
            // e.g. no space left. The index still works until the app closes.
            console.warn('Could not store the tune index', e);
        }
    }

    async readStoredTuneIndex() {
        try {
            const [tuneIndex, metadata] = await getMany(['tuneIndex', 'tuneIndexMetadata']);
            // Older versions of the app could store an empty index after a
            //  failed download. Ignoring it downloads a good one.
            if (tuneIndex && isValidIndexData(tuneIndex.indexData)) {
                return {
                    indexData: tuneIndex.indexData,
                    metadata: isValidMetadata(metadata) ? metadata : {'v': 0}
                };
            }
        } catch (e) {
            console.warn('Could not read the stored tune index', e);
        }
        return null;
    }

    async setupTuneIndex(cb) {
        // This is the entry point, run every application start, for
        //  loading in the tune index ASAP and also maintaining an up-to-date
        //  offline copy.
        let t0 = performance.now();
        let analyticsData = {
            'newly_installed': false,
            'newly_updated': false
        };
        console.time('tune-index-setup');
        console.time('tune-index-load');

        let current = await this.readStoredTuneIndex();
        if (!current) {
            console.debug('No tune index was cached, requesting download');
            current = await this.fetchFirstTuneIndex();
            analyticsData['newly_installed'] = true;
            analyticsData['days_since_update'] = 0;
            await this.storeTuneIndex(current);
        }

        // Load (so the user can start using the application)
        await this.loadTuneIndex(current);
        console.timeEnd('tune-index-load');

        // THEN check the latest version and upgrade, also what is loaded now.
        //  If anything fails (e.g. offline), keep the index we have.
        try {
            const remote = await this.fetchJSON(
                `${TUNE_INDEX_METADATA_URL}?t=${Date.now()}`, {cache: 'no-store'});
            console.debug(`Tune index remote: ${remote['v']}, local: ${current.metadata['v']}`);
            if (isValidMetadata(remote) && remote['v'] !== current.metadata['v']) {
                console.debug('Upgrading tune index');
                current = await this.fetchTuneIndex(true);
                await this.loadTuneIndex(current);
                await this.storeTuneIndex(current);
                analyticsData['newly_updated'] = true;
                analyticsData['days_since_update'] = 0;
            }
        } catch (e) {
            console.warn('Could not update the tune index', e);
        }
        analyticsData['tune_index_metadata_version'] = current.metadata['v'];

        console.timeEnd('tune-index-setup');

        let tEnd = performance.now();
        analyticsData['wall_time'] = tEnd - t0;

        cb(analyticsData);
    }

    async loadTuneIndex(tuneIndex) {
        console.time('tune-index-to-wasm');
        await this.loadedWASM;
        await this.folkfriendWASM.load_index_from_json_obj(tuneIndex.indexData);
        this.setLoadedIndex();
        console.timeEnd('tune-index-to-wasm');
    }

    async setSampleRate(sampleRate) {
        await this.loadedWASM;

        // This can fail by returning false. We never actually check the return
        //  value because it can only fail if passed an invalid sample rate,
        //  and it's trivial to check the sample rate before passing that value
        //  into this worker. It should be impossible for an invalid sample 
        //  rate to make it to the worker, but even if it does the WASM backend
        //  simply ignores the invalid sample rate and stays on the default.
        await this.folkfriendWASM.set_sample_rate(sampleRate);
        this.setLoadedSampleRate();
    }

    async feedEntirePCMSignal(PCMSignal) {
        const frames = Math.floor(PCMSignal.length / ffConfig.SPEC_WINDOW_SIZE);
        if (frames === 0) {
            throw 'PCM signal too short';
        }
        for (let i = 0; i < frames; i++) {
            const PCMWindow = PCMSignal.slice(
                ffConfig.SPEC_WINDOW_SIZE * i,
                ffConfig.SPEC_WINDOW_SIZE * (i + 1)
            );
            await this.feedSinglePCMWindow(PCMWindow);
        }
    }

    async feedSinglePCMWindow(PCMWindow) {
        await this.loadedWASM;
        await this.loadedSampleRate;
        const ptr = await this.folkfriendWASM.alloc_single_pcm_window();
        const arr = await this.folkfriendWASM.get_allocated_pcm_window(ptr);

        arr.set(PCMWindow);

        await this.folkfriendWASM.feed_single_pcm_window(ptr);
        // console.debug("feedSinglePCMWindow: complete");
    }

    async flushPCMBuffer() {
        await this.folkfriendWASM.flush_pcm_buffer();
    }

    async transcribePCMBuffer(cb) {
        try {
            const contour = await this.folkfriendWASM.transcribe_pcm_buffer();
            cb(contour);
        } catch (e) {
            console.error(e);
            console.warn('Aborting transcribePCMBuffer');
            cb(JSON.stringify({
                'error': 'An error ocurred whilst transcribing audio.'
            }));
        }
    }

    async runTranscriptionQuery(query, cb) {
        await this.loadedWASM;
        await this.loadedIndex;
        const response = await this.folkfriendWASM.run_transcription_query(query);
        cb(JSON.parse(response));
    }

    async tuningOffsetCents(cb) {
        await this.loadedWASM;
        cb(this.folkfriendWASM.tuning_offset_cents());
    }

    async transcribePCMBufferSnapshot(cb) {
        try {
            const contour = await this.folkfriendWASM.transcribe_pcm_buffer_snapshot();
            cb(contour);
        } catch (e) {
            console.error(e);
            cb(JSON.stringify({
                'error': 'An error ocurred whilst transcribing audio.'
            }));
        }
    }

    async runNameQuery(query, cb) {
        await this.loadedWASM;
        await this.loadedIndex;
        const response = await this.folkfriendWASM.run_name_query(query);
        cb(JSON.parse(response));
    }
}

const folkfriendWASMWrapper = new FolkFriendWASMWrapper();
Comlink.expose(folkfriendWASMWrapper);