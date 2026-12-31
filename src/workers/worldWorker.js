import { generateWorldMapPixels, generateMinimapTilePixels } from '../world/mapData.js';
import { generateChunkData, collectChunkTransferables } from '../world/chunkData.js';

self.onmessage = e => {
  const msg = e.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'chunk') {
    const { id, cx, cz, lod, propDensity } = msg;
    const chunkData = generateChunkData(cx, cz, lod, propDensity);
    const transfers = collectChunkTransferables(chunkData);
    self.postMessage({ type: 'chunk', id, data: chunkData }, transfers);
    return;
  }

  if (msg.type === 'worldmap') {
    const { id, centerX, centerZ, range, res } = msg;
    const pixels = generateWorldMapPixels(centerX, centerZ, range, res);
    self.postMessage(
      { type: 'worldmap', id, centerX, centerZ, range, res, pixels },
      [pixels.buffer],
    );
    return;
  }

  if (msg.type === 'minimapTile') {
    const { id, tx, tz, res, worldSize } = msg;
    const pixels = generateMinimapTilePixels(tx, tz, res, worldSize);
    self.postMessage(
      { type: 'minimapTile', id, tx, tz, res, worldSize, pixels },
      [pixels.buffer],
    );
  }
};
