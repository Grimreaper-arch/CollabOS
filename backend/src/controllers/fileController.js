import fs from "node:fs/promises";
import File from "../models/File.js";
import Task from "../models/Task.js";
import ApiError from "../utils/ApiError.js";
import { can } from "../middleware/auth.js";
import { canManageProject, canManageTask, getProjectFor, same } from "../utils/access.js";
import { logActivity, notify } from "../utils/events.js";
import { removeStored, sendStored, storeUpload } from "../services/storage.js";
import { assertStorageFor } from "../services/plans.js";
import { matchesType } from "../utils/fileSignature.js";


// POST /api/projects/:id/files  (multipart form: field "file", optional "taskId")
// Shared project files need "files.upload". With taskId it's a task submission,
// which the assignee can always make (so even junior roles can hand in their work).
export async function uploadProjectFile(req, res) {
    if (!req.file) throw new ApiError(400, "Choose a file to upload.");

    let storedName = null;
    try {
        // The browser's claimed type must match the file's real contents.
        if (!(await matchesType(req.file.path, req.file.mimetype))) {
            throw new ApiError(400, "This file's contents don't match its type. Renamed files can't be uploaded.");
        }
        const project = await getProjectFor(req, req.params.id);

        let task = null;
        if (req.body.taskId) {
            task = await Task.findOne({ _id: req.body.taskId, project: project._id });
            if (!task) throw new ApiError(404, "Task not found in this project.");
            if (!same(task.assignee, req.user._id) && !canManageTask(req, task, project)) {
                throw new ApiError(403, "You can only attach files to your own tasks.");
            }
        } else if (!can(req, "files.upload")) {
            throw new ApiError(403, `Your role (${req.role.name}) can't upload shared project files.`);
        }

        // The organization's total storage is limited by its plan.
        await assertStorageFor(req.org, req.file.size);

        storedName = await storeUpload(req.file, "files");
        const file = await File.create({
            project: project._id,
            task: task?._id || null,
            uploadedBy: req.user._id,
            originalName: req.file.originalname,
            storedName,
            mimeType: req.file.mimetype,
            size: req.file.size
        });

        await logActivity(project, req.user._id, `${req.user.fullName} uploaded ${file.originalName}${task ? ` for "${task.title}"` : ""}.`);
        if (task && !same(task.assignedBy, req.user._id)) {
            await notify(task.assignedBy, `${req.user.fullName} submitted ${file.originalName} for "${task.title}".`, `/projects/${project._id}`, "task", project.org);
        }

        res.status(201).json({ file: await file.populate("uploadedBy", "fullName") });
    } catch (error) {
        // The upload was rejected, so don't keep the file (on disk or in the database).
        await fs.rm(req.file.path, { force: true });
        if (storedName) await removeStored(storedName, "files");
        throw error;
    }
}

// GET /api/projects/:id/files
// Project managers see everything; others see shared files plus submissions for their own tasks.
export async function listProjectFiles(req, res) {
    const project = await getProjectFor(req, req.params.id);
    const filter = { project: project._id };

    if (!canManageProject(req, project) && !can(req, "tasks.manage_all")) {
        const visibleTasks = await Task.find({ project: project._id, $or: [{ assignee: req.user._id }, { assignedBy: req.user._id }] }).select("_id");
        filter.$or = [{ task: null }, { task: { $in: visibleTasks.map((t) => t._id) } }];
    }

    const files = await File.find(filter)
        .populate("uploadedBy", "fullName")
        .populate("task", "title assignee")
        .sort({ createdAt: -1 });

    res.json({
        files: files.map((f) => ({
            ...f.toObject(),
            canDelete: same(f.uploadedBy, req.user._id) || canManageProject(req, project) || can(req, "files.delete_any")
        }))
    });
}

async function getFileFor(req, fileId) {
    const file = await File.findById(fileId).populate("task", "assignee assignedBy");
    if (!file) throw new ApiError(404, "File not found.");

    const project = await getProjectFor(req, file.project);
    if (file.task && !same(file.task.assignee, req.user._id) && !canManageTask(req, file.task, project) && !canManageProject(req, project)) {
        throw new ApiError(403, "You do not have access to this file.");
    }
    return { file, project };
}

// GET /api/files/:id/download
export async function downloadFile(req, res) {
    const { file } = await getFileFor(req, req.params.id);
    await sendStored(res, file.storedName, "files", { filename: file.originalName, contentType: file.mimeType });
}

// DELETE /api/files/:id  (uploader, project manager, or files.delete_any)
export async function deleteFile(req, res) {
    const { file, project } = await getFileFor(req, req.params.id);
    const allowed = same(file.uploadedBy, req.user._id) || canManageProject(req, project) || can(req, "files.delete_any");
    if (!allowed) throw new ApiError(403, "Only the uploader, the project lead, or someone with 'files.delete_any' can delete this file.");

    await removeStored(file.storedName, "files");
    await file.deleteOne();
    res.json({ message: "File deleted." });
}
