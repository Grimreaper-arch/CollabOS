// Where uploaded files live. Multer first saves an upload to a temporary file; storeUpload() then
// moves it into MongoDB (GridFS: the file is split into chunks in the "uploads" collections).
// Keeping files in the database means they survive the server restarting or moving to another
// host, which matters on hosts like Render where the server's own disk is wiped on every restart.
//
// Files saved before this change live on disk (backend/uploads); they're still read from there.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import mongoose from "mongoose";
import { UPLOAD_ROOT } from "../middleware/upload.js";

const PREFIX = "db:";
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "uploads" });
const idOf = (stored) => new mongoose.Types.ObjectId(stored.slice(PREFIX.length));
const inDatabase = (stored) => typeof stored === "string" && stored.startsWith(PREFIX);

// Copies the temporary file Multer wrote into the database, removes the temporary file,
// and returns the name to keep in our own records ("db:<id>").
export async function storeUpload(file, folder) {
    try {
        const upload = bucket().openUploadStream(file.originalname, { metadata: { folder, contentType: file.mimetype } });
        await pipeline(fs.createReadStream(file.path), upload);
        return `${PREFIX}${upload.id}`;
    } finally {
        await fsp.rm(file.path, { force: true });
    }
}

// A readable stream of a stored file, or null if it no longer exists.
export async function openStored(stored, folder) {
    if (inDatabase(stored)) {
        const id = idOf(stored);
        const found = await bucket().find({ _id: id }).limit(1).toArray();
        return found.length ? bucket().openDownloadStream(id) : null;
    }
    const filePath = path.join(UPLOAD_ROOT, folder, path.basename(stored));
    return fs.existsSync(filePath) ? fs.createReadStream(filePath) : null;
}

// Deletes a stored file. Missing files are ignored.
export async function removeStored(stored, folder) {
    if (!stored) return;
    if (inDatabase(stored)) {
        await bucket().delete(idOf(stored)).catch(() => {});
        return;
    }
    await fsp.rm(path.join(UPLOAD_ROOT, folder, path.basename(stored)), { force: true });
}

// Sends a stored file as the response (or 404 if it's gone).
export async function sendStored(res, stored, folder, { filename, contentType, cache } = {}) {
    const stream = await openStored(stored, folder);
    if (!stream) return res.status(404).json({ message: "File not found." });
    if (contentType) res.type(contentType);
    if (filename) res.attachment(filename);
    if (cache) res.set("Cache-Control", cache);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
}
