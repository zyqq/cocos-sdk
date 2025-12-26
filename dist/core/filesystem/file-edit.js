"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.insertTextAtLine = insertTextAtLine;
exports.eraseLinesInRange = eraseLinesInRange;
exports.findTextOccurrencesInFile = findTextOccurrencesInFile;
exports.replaceTextInFile = replaceTextInFile;
exports.queryLinesInFile = queryLinesInFile;
const fs_1 = __importDefault(require("fs"));
const os_1 = require("os");
const readline_1 = __importDefault(require("readline"));
// Dynamic import for ESM module
let replaceInFileModule = null;
async function getReplaceInFile() {
    if (!replaceInFileModule) {
        replaceInFileModule = await import("replace-in-file");
    }
    return replaceInFileModule.replaceInFile;
}
const path_1 = __importDefault(require("path"));
const path_2 = require("../base/utils/path");
const assets_1 = require("../../core/assets");
const manager_1 = require("@cocos/asset-db/libs/manager");
function writeTextToStream(writeStream, text) {
    let succeeded = true;
    // Append EOL to maintain line breaks
    writeStream.write(text + os_1.EOL, 'utf-8', (err) => {
        if (err) {
            console.error('Error writing file:', err.message);
            succeeded = false;
        }
    });
    return succeeded;
}
function getScriptFilename(dbURL, fileType) {
    fileType = '.' + fileType.toLowerCase(); // Ensure fileType starts with a dot
    const filename = (0, manager_1.queryPath)(dbURL);
    if (filename === '') {
        throw new Error('Filename cannot be empty.');
    }
    const projectDir = (0, path_2.resolveToRaw)('project://assets');
    // Check if the rawPath is within the projectDir/assets
    if (!(0, path_2.contains)(projectDir, filename)) {
        throw new Error('Unsafe file path detected.');
    }
    const ext = path_1.default.extname(filename).toLowerCase();
    if (ext != fileType) {
        throw new Error(`File extension mismatch. Expected ${fileType}, but got ${ext}.`);
    }
    return filename;
}
async function insertTextAtLine(dbURL, fileType, lineNumber, textToInsert) {
    --lineNumber; // Convert to zero-based index
    if (textToInsert.length === 0) {
        throw new Error('Text to insert cannot be empty.');
    }
    if (lineNumber < 0) {
        throw new Error('Line number must be non-negative.');
    }
    const filename = getScriptFilename(dbURL, fileType);
    const fileStream = fs_1.default.createReadStream(filename);
    const rl = readline_1.default.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });
    // Create a temporary write stream
    const writeStream = fs_1.default.createWriteStream(filename + '.tmp');
    let currentLine = 0;
    let modified = false;
    let errorOccurred = false;
    try {
        for await (const line of rl) {
            if (currentLine === lineNumber) { // Insert text before the current line
                if (!writeTextToStream(writeStream, textToInsert)) {
                    errorOccurred = true;
                    break;
                }
                modified = true;
            }
            // Write the current line
            if (!writeTextToStream(writeStream, line)) {
                errorOccurred = true;
                break;
            }
            ++currentLine;
        }
    }
    catch (err) {
        console.error('insertTextAtLine error:', err);
        errorOccurred = true;
    }
    if (!errorOccurred && !modified) { // If lineNumber is greater than total lines, append at the end
        if (!writeTextToStream(writeStream, textToInsert)) {
            errorOccurred = true;
        }
        else {
            modified = true;
        }
    }
    // Close the read stream
    rl.close();
    fileStream.close();
    // Close the write stream
    writeStream.end();
    // If an error occurred, delete the temporary file
    if (errorOccurred || !modified) {
        fs_1.default.unlinkSync(filename + '.tmp');
        throw new Error('Failed to insert text at the specified line.');
    }
    // Replace the original file with the modified temporary file
    fs_1.default.renameSync(filename + '.tmp', filename);
    // Reimport script
    await assets_1.assetManager.reimportAsset(dbURL);
    return true;
}
// End line is inclusive
async function eraseLinesInRange(dbURL, fileType, startLine, endLine) {
    --startLine; // Convert to zero-based index
    --endLine; // Convert to zero-based index
    // End line must be greater than or equal to start line
    if (startLine > endLine) {
        throw new Error('End line must be greater than or equal to start line.');
    }
    if (startLine < 0 || endLine < 0) {
        throw new Error('Line numbers must be non-negative.');
    }
    const filename = getScriptFilename(dbURL, fileType);
    const fileStream = fs_1.default.createReadStream(filename);
    const rl = readline_1.default.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });
    // Create a temporary write stream
    const writeStream = fs_1.default.createWriteStream(filename + '.tmp');
    let currentLine = 0;
    let modified = false;
    let errorOccurred = false;
    try {
        for await (const line of rl) {
            if (currentLine < startLine || currentLine > endLine) {
                // Write the current line if it's outside the range
                if (!writeTextToStream(writeStream, line)) {
                    errorOccurred = true;
                    break;
                }
            }
            else {
                modified = true; // Lines in range are skipped
            }
            ++currentLine;
        }
    }
    catch (err) {
        console.error('eraseLinesInRange error:', err);
        errorOccurred = true;
    }
    // Close the read stream
    rl.close();
    fileStream.close();
    // Close the write stream
    writeStream.end();
    // If an error occurred, delete the temporary file
    if (errorOccurred) {
        fs_1.default.unlinkSync(filename + '.tmp');
        throw new Error('Failed to erase lines in the specified range.');
    }
    // Replace the original file with the modified temporary file
    if (modified) {
        fs_1.default.renameSync(filename + '.tmp', filename);
        await assets_1.assetManager.reimportAsset(dbURL);
        return true;
    }
    else {
        fs_1.default.unlinkSync(filename + '.tmp');
        throw new Error('No lines were erased. Please check the specified range.');
    }
}
function findTextOccurrencesInFile(filename, targetText) {
    // Simple string search to count occurrences
    const searchStrLen = targetText.length;
    // Read the entire file content as a string
    const str = fs_1.default.readFileSync(filename, 'utf8');
    let index = -1;
    let startIndex = 0;
    let count = 0;
    while ((index = str.indexOf(targetText, startIndex)) > -1) {
        ++count;
        startIndex = index + searchStrLen;
    }
    return count;
}
async function replaceTextInFile(dbURL, fileType, targetText, replacementText, regex) {
    const filename = getScriptFilename(dbURL, fileType);
    let count = 0;
    if (regex) {
        // First, count occurrences
        const replaceInFile = await getReplaceInFile();
        const results = await replaceInFile({
            files: filename,
            from: new RegExp(targetText, 'g'), // Global replace
            to: replacementText,
            countMatches: true,
            dry: true, // Dry run to count matches first
        });
        for (const result of results) {
            if (result.numMatches) {
                count += result.numMatches;
            }
        }
    }
    else {
        count = findTextOccurrencesInFile(filename, targetText);
    }
    if (count > 1) {
        throw new Error(`Multiple (${count}) occurrences found. File is not changed.`);
    }
    if (count == 1) {
        const replaceInFile = await getReplaceInFile();
        const results = await replaceInFile({
            files: filename,
            from: regex
                ? new RegExp(targetText, 'g') // Global replace
                : targetText, // First occurrence
            to: replacementText,
        });
        await assets_1.assetManager.reimportAsset(dbURL);
        return results.some(result => result.hasChanged);
    }
    throw new Error('No occurrences found. File is not changed.');
}
async function queryLinesInFile(dbURL, fileType, startLine, lineCount) {
    --startLine; // Convert to zero-based index
    if (startLine < 0) {
        throw new Error('Start line must be non-negative.');
    }
    if (lineCount === 0) {
        throw new Error('Line count must be greater than zero or negative for all lines.');
    }
    const filename = getScriptFilename(dbURL, fileType);
    const fileStream = fs_1.default.createReadStream(filename);
    const rl = readline_1.default.createInterface({
        input: fileStream,
        crlfDelay: Infinity
    });
    let content = '';
    let currentLine = 0;
    for await (const line of rl) {
        if (currentLine >= startLine && (currentLine < startLine + lineCount || lineCount < 0)) {
            content = content.concat(`${currentLine + 1}\t${line}` + os_1.EOL);
        }
        ++currentLine;
    }
    // Close the read stream
    rl.close();
    fileStream.close();
    return content;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZmlsZS1lZGl0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2NvcmUvZmlsZXN5c3RlbS9maWxlLWVkaXQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7QUF5Q0EsNENBMEVDO0FBR0QsOENBOERDO0FBRUQsOERBZ0JDO0FBRUQsOENBeUNDO0FBRUQsNENBaUNDO0FBcFJELDRDQUFvQjtBQUNwQiwyQkFBeUI7QUFDekIsd0RBQWdDO0FBQ2hDLHFEQUFnRDtBQUNoRCxnREFBd0I7QUFDeEIsNkNBQTREO0FBQzVELDhDQUFpRDtBQUNqRCwwREFBeUQ7QUFFekQsU0FBUyxpQkFBaUIsQ0FBQyxXQUEyQixFQUFFLElBQVk7SUFDaEUsSUFBSSxTQUFTLEdBQUcsSUFBSSxDQUFDO0lBQ3JCLHFDQUFxQztJQUNyQyxXQUFXLENBQUMsS0FBSyxDQUFDLElBQUksR0FBRyxRQUFHLEVBQUUsT0FBTyxFQUFFLENBQUMsR0FBRyxFQUFFLEVBQUU7UUFDM0MsSUFBSSxHQUFHLEVBQUUsQ0FBQztZQUNOLE9BQU8sQ0FBQyxLQUFLLENBQUMscUJBQXFCLEVBQUUsR0FBRyxDQUFDLE9BQU8sQ0FBQyxDQUFDO1lBQ2xELFNBQVMsR0FBRyxLQUFLLENBQUM7UUFDdEIsQ0FBQztJQUNMLENBQUMsQ0FBQyxDQUFDO0lBQ0gsT0FBTyxTQUFTLENBQUM7QUFDckIsQ0FBQztBQUVELFNBQVMsaUJBQWlCLENBQUMsS0FBYSxFQUFFLFFBQWdCO0lBQ3RELFFBQVEsR0FBRyxHQUFHLEdBQUcsUUFBUSxDQUFDLFdBQVcsRUFBRSxDQUFDLENBQUMsb0NBQW9DO0lBRTdFLE1BQU0sUUFBUSxHQUFHLElBQUEsbUJBQVMsRUFBQyxLQUFLLENBQUMsQ0FBQztJQUNsQyxJQUFJLFFBQVEsS0FBSyxFQUFFLEVBQUUsQ0FBQztRQUNsQixNQUFNLElBQUksS0FBSyxDQUFDLDJCQUEyQixDQUFDLENBQUM7SUFDakQsQ0FBQztJQUNELE1BQU0sVUFBVSxHQUFHLElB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U0FBUyxJQUFJLFNBQVMsR0FBRyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQ3JGLE9BQU8sR0FBRyxPQUFPLENBQUMsTUFBTSxDQUFDLEdBQUcsV0FBVyxHQUFHLENBQUMsS0FBSyxJQUFJLEVBQUUsR0FBRyxRQUFHLENBQUMsQ0FBQztRQUNsRSxDQUFDO1FBQ0QsRUFBRSxXQUFXLENBQUM7SUFDbEIsQ0FBQztJQUVELHdCQUF3QjtJQUN4QixFQUFFLENBQUMsS0FBSyxFQUFFLENBQUM7SUFDWCxVQUFVLENBQUMsS0FBSyxFQUFFLENBQUM7SUFFbkIsT0FBTyxPQUFPLENBQUM7QUFDbkIsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbImltcG9ydCBmcyBmcm9tICdmcyc7XG5pbXBvcnQgeyBFT0wgfSBmcm9tICdvcyc7XG5pbXBvcnQgcmVhZGxpbmUgZnJvbSAncmVhZGxpbmUnO1xuaW1wb3J0IHsgcmVwbGFjZUluRmlsZSB9IGZyb20gJ3JlcGxhY2UtaW4tZmlsZSc7XG5pbXBvcnQgcGF0aCBmcm9tICdwYXRoJztcbmltcG9ydCB7IHJlc29sdmVUb1JhdywgY29udGFpbnMgfSBmcm9tICcuLi9iYXNlL3V0aWxzL3BhdGgnO1xuaW1wb3J0IHsgYXNzZXRNYW5hZ2VyIH0gZnJvbSAnLi4vLi4vY29yZS9hc3NldHMnO1xuaW1wb3J0IHsgcXVlcnlQYXRoIH0gZnJvbSAnQGNvY29zL2Fzc2V0LWRiL2xpYnMvbWFuYWdlcic7XG5cbmZ1bmN0aW9uIHdyaXRlVGV4dFRvU3RyZWFtKHdyaXRlU3RyZWFtOiBmcy5Xcml0ZVN0cmVhbSwgdGV4dDogc3RyaW5nKTogYm9vbGVhbiB7XG4gICAgbGV0IHN1Y2NlZWRlZCA9IHRydWU7XG4gICAgLy8gQXBwZW5kIEVPTCB0byBtYWludGFpbiBsaW5lIGJyZWFrc1xuICAgIHdyaXRlU3RyZWFtLndyaXRlKHRleHQgKyBFT0wsICd1dGYtOCcsIChlcnIpID0+IHtcbiAgICAgICAgaWYgKGVycikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignRXJyb3Igd3JpdGluZyBmaWxlOicsIGVyci5tZXNzYWdlKTtcbiAgICAgICAgICAgIHN1Y2NlZWRlZCA9IGZhbHNlO1xuICAgICAgICB9XG4gICAgfSk7XG4gICAgcmV0dXJuIHN1Y2NlZWRlZDtcbn1cblxuZnVuY3Rpb24gZ2V0U2NyaXB0RmlsZW5hbWUoZGJVUkw6IHN0cmluZywgZmlsZVR5cGU6IHN0cmluZyk6IHN0cmluZyB7XG4gICAgZmlsZVR5cGUgPSAnLicgKyBmaWxlVHlwZS50b0xvd2VyQ2FzZSgpOyAvLyBFbnN1cmUgZmlsZVR5cGUgc3RhcnRzIHdpdGggYSBkb3RcblxuICAgIGNvbnN0IGZpbGVuYW1lID0gcXVlcnlQYXRoKGRiVVJMKTtcbiAgICBpZiAoZmlsZW5hbWUgPT09ICcnKSB7XG4gICAgICAgIHRocm93IG5ldyBFcnJvcignRmlsZW5hbWUgY2Fubm90IGJlIGVtcHR5LicpO1xuICAgIH1cbiAgICBjb25zdCBwcm9qZWN0RGlyID0gcmVzb2x2ZVRvUmF3KCdwcm9qZWN0Oi8vYXNzZXRzJyk7XG4gICAgLy8gQ2hlY2sgaWYgdGhlIHJhd1BhdGggaXMgd2l0aGluIHRoZSBwcm9qZWN0RGlyL2Fzc2V0c1xuICAgIGlmICghY29udGFpbnMocHJvamVjdERpciwgZmlsZW5hbWUpKSB7XG4gICAgICAgIHRocm93IG5ldyBFcnJvcignVW5zYWZlIGZpbGUgcGF0aCBkZXRlY3RlZC4nKTtcbiAgICB9XG4gICAgY29uc3QgZXh0ID0gcGF0aC5leHRuYW1lKGZpbGVuYW1lKS50b0xvd2VyQ2FzZSgpO1xuXG4gICAgaWYgKGV4dCAhPSBmaWxlVHlwZSkge1xuICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYEZpbGUgZXh0ZW5zaW9uIG1pc21hdGNoLiBFeHBlY3RlZCAke2ZpbGVUeXBlfSwgYnV0IGdvdCAke2V4dH0uYCk7XG4gICAgfVxuICAgIHJldHVybiBmaWxlbmFtZTtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGluc2VydFRleHRBdExpbmUoXG4gICAgZGJVUkw6IHN0cmluZywgZmlsZVR5cGU6IHN0cmluZywgbGluZU51bWJlcjogbnVtYmVyLCB0ZXh0VG9JbnNlcnQ6IHN0cmluZyk6IFByb21pc2U8Ym9vbGVhbj4ge1xuICAgIC0tbGluZU51bWJlcjsgLy8gQ29udmVydCB0byB6ZXJvLWJhc2VkIGluZGV4XG5cbiAgICBpZiAodGV4dFRvSW5zZXJ0Lmxlbmd0aCA9PT0gMCkge1xuICAgICAgICB0aHJvdyBuZXcgRXJyb3IoJ1RleHQgdG8gaW5zZXJ0IGNhbm5vdCBiZSBlbXB0eS4nKTtcbiAgICB9XG4gICAgaWYgKGxpbmVOdW1iZXIgPCAwKSB7XG4gICAgICAgIHRocm93IG5ldyBFcnJvcignTGluZSBudW1iZXIgbXVzdCBiZSBub24tbmVnYXRpdmUuJyk7XG4gICAgfVxuXG4gICAgY29uc3QgZmlsZW5hbWUgPSBnZXRTY3JpcHRGaWxlbmFtZShkYlVSTCwgZmlsZVR5cGUpO1xuICAgIGNvbnN0IGZpbGVTdHJlYW0gPSBmcy5jcmVhdGVSZWFkU3RyZWFtKGZpbGVuYW1lKTtcblxuICAgIGNvbnN0IHJsID0gcmVhZGxpbmUuY3JlYXRlSW50ZXJmYWNlKHtcbiAgICAgICAgaW5wdXQ6IGZpbGVTdHJlYW0sXG4gICAgICAgIGNybGZEZWxheTogSW5maW5pdHlcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBhIHRlbXBvcmFyeSB3cml0ZSBzdHJlYW1cbiAgICBjb25zdCB3cml0ZVN0cmVhbSA9IGZzLmNyZWF0ZVdyaXRlU3RyZWFtKGZpbGVuYW1lICsgJy50bXAnKTtcblxuICAgIGxldCBjdXJyZW50TGluZSA9IDA7XG4gICAgbGV0IG1vZGlmaWVkID0gZmFsc2U7XG4gICAgbGV0IGVycm9yT2NjdXJyZWQgPSBmYWxzZTtcbiAgICB0cnkge1xuICAgICAgICBmb3IgYXdhaXQgKGNvbnN0IGxpbmUgb2YgcmwpIHtcbiAgICAgICAgICAgIGlmIChjdXJyZW50TGluZSA9PT0gbGluZU51bWJlcikgeyAvLyBJbnNlcnQgdGV4dCBiZWZvcmUgdGhlIGN1cnJlbnQgbGluZVxuICAgICAgICAgICAgICAgIGlmICghd3JpdGVUZXh0VG9TdHJlYW0od3JpdGVTdHJlYW0sIHRleHRUb0luc2VydCkpIHtcbiAgICAgICAgICAgICAgICAgICAgZXJyb3JPY2N1cnJlZCA9IHRydWU7XG4gICAgICAgICAgICAgICAgICAgIGJyZWFrO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBtb2RpZmllZCA9IHRydWU7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICAvLyBXcml0ZSB0aGUgY3VycmVudCBsaW5lXG4gICAgICAgICAgICBpZiAoIXdyaXRlVGV4dFRvU3RyZWFtKHdyaXRlU3RyZWFtLCBsaW5lKSkge1xuICAgICAgICAgICAgICAgIGVycm9yT2NjdXJyZWQgPSB0cnVlO1xuICAgICAgICAgICAgICAgIGJyZWFrO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgKytjdXJyZW50TGluZTtcbiAgICAgICAgfVxuICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICBjb25zb2xlLmVycm9yKCdpbnNlcnRUZXh0QXRMaW5lIGVycm9yOicsIGVycik7XG4gICAgICAgIGVycm9yT2NjdXJyZWQgPSB0cnVlO1xuICAgIH1cblxuICAgIGlmICghZXJyb3JPY2N1cnJlZCAmJiAhbW9kaWZpZWQpIHsgLy8gSWYgbGluZU51bWJlciBpcyBncmVhdGVyIHRoYW4gdG90YWwgbGluZXMsIGFwcGVuZCBhdCB0aGUgZW5kXG4gICAgICAgIGlmICghd3JpdGVUZXh0VG9TdHJlYW0od3JpdGVTdHJlYW0sIHRleHRUb0luc2VydCkpIHtcbiAgICAgICAgICAgIGVycm9yT2NjdXJyZWQgPSB0cnVlO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbW9kaWZpZWQgPSB0cnVlO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLy8gQ2xvc2UgdGhlIHJlYWQgc3RyZWFtXG4gICAgcmwuY2xvc2UoKTtcbiAgICBmaWxlU3RyZWFtLmNsb3NlKCk7XG5cbiAgICAvLyBDbG9zZSB0aGUgd3JpdGUgc3RyZWFtXG4gICAgd3JpdGVTdHJlYW0uZW5kKCk7XG5cbiAgICAvLyBJZiBhbiBlcnJvciBvY2N1cnJlZCwgZGVsZXRlIHRoZSB0ZW1wb3JhcnkgZmlsZVxuICAgIGlmIChlcnJvck9jY3VycmVkIHx8ICFtb2RpZmllZCkge1xuICAgICAgICBmcy51bmxpbmtTeW5jKGZpbGVuYW1lICsgJy50bXAnKTtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKCdGYWlsZWQgdG8gaW5zZXJ0IHRleHQgYXQgdGhlIHNwZWNpZmllZCBsaW5lLicpO1xuICAgIH1cblxuICAgIC8vIFJlcGxhY2UgdGhlIG9yaWdpbmFsIGZpbGUgd2l0aCB0aGUgbW9kaWZpZWQgdGVtcG9yYXJ5IGZpbGVcbiAgICBmcy5yZW5hbWVTeW5jKGZpbGVuYW1lICsgJy50bXAnLCBmaWxlbmFtZSk7XG5cbiAgICAvLyBSZWltcG9ydCBzY3JpcHRcbiAgICBhd2FpdCBhc3NldE1hbmFnZXIucmVpbXBvcnRBc3NldChkYlVSTCk7XG5cbiAgICByZXR1cm4gdHJ1ZTtcbn1cblxuLy8gRW5kIGxpbmUgaXMgaW5jbHVzaXZlXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gZXJhc2VMaW5lc0luUmFuZ2UoXG4gICAgZGJVUkw6IHN0cmluZywgZmlsZVR5cGU6IHN0cmluZywgc3RhcnRMaW5lOiBudW1iZXIsIGVuZExpbmU6IG51bWJlcik6IFByb21pc2U8Ym9vbGVhbj4ge1xuICAgIC0tc3RhcnRMaW5lOyAvLyBDb252ZXJ0IHRvIHplcm8tYmFzZWQgaW5kZXhcbiAgICAtLWVuZExpbmU7ICAgLy8gQ29udmVydCB0byB6ZXJvLWJhc2VkIGluZGV4XG5cbiAgICAvLyBFbmQgbGluZSBtdXN0IGJlIGdyZWF0ZXIgdGhhbiBvciBlcXVhbCB0byBzdGFydCBsaW5lXG4gICAgaWYgKHN0YXJ0TGluZSA+IGVuZExpbmUpIHtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKCdFbmQgbGluZSBtdXN0IGJlIGdyZWF0ZXIgdGhhbiBvciBlcXVhbCB0byBzdGFydCBsaW5lLicpO1xuICAgIH1cbiAgICBpZiAoc3RhcnRMaW5lIDwgMCB8fCBlbmRMaW5lIDwgMCkge1xuICAgICAgICB0aHJvdyBuZXcgRXJyb3IoJ0xpbmUgbnVtYmVycyBtdXN0IGJlIG5vbi1uZWdhdGl2ZS4nKTtcbiAgICB9XG5cbiAgICBjb25zdCBmaWxlbmFtZSA9IGdldFNjcmlwdEZpbGVuYW1lKGRiVVJMLCBmaWxlVHlwZSk7XG4gICAgY29uc3QgZmlsZVN0cmVhbSA9IGZzLmNyZWF0ZVJlYWRTdHJlYW0oZmlsZW5hbWUpO1xuICAgIGNvbnN0IHJsID0gcmVhZGxpbmUuY3JlYXRlSW50ZXJmYWNlKHtcbiAgICAgICAgaW5wdXQ6IGZpbGVTdHJlYW0sXG4gICAgICAgIGNybGZEZWxheTogSW5maW5pdHlcbiAgICB9KTtcbiAgICAvLyBDcmVhdGUgYSB0ZW1wb3Jhcnkgd3JpdGUgc3RyZWFtXG4gICAgY29uc3Qgd3JpdGVTdHJlYW0gPSBmcy5jcmVhdGVXcml0ZVN0cmVhbShmaWxlbmFtZSArICcudG1wJyk7XG4gICAgbGV0IGN1cnJlbnRMaW5lID0gMDtcbiAgICBsZXQgbW9kaWZpZWQgPSBmYWxzZTtcbiAgICBsZXQgZXJyb3JPY2N1cnJlZCA9IGZhbHNlO1xuICAgIHRyeSB7XG4gICAgICAgIGZvciBhd2FpdCAoY29uc3QgbGluZSBvZiBybCkge1xuICAgICAgICAgICAgaWYgKGN1cnJlbnRMaW5lIDwgc3RhcnRMaW5lIHx8IGN1cnJlbnRMaW5lID4gZW5kTGluZSkge1xuICAgICAgICAgICAgICAgIC8vIFdyaXRlIHRoZSBjdXJyZW50IGxpbmUgaWYgaXQncyBvdXRzaWRlIHRoZSByYW5nZVxuICAgICAgICAgICAgICAgIGlmICghd3JpdGVUZXh0VG9TdHJlYW0od3JpdGVTdHJlYW0sIGxpbmUpKSB7XG4gICAgICAgICAgICAgICAgICAgIGVycm9yT2NjdXJyZWQgPSB0cnVlO1xuICAgICAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIG1vZGlmaWVkID0gdHJ1ZTsgLy8gTGluZXMgaW4gcmFuZ2UgYXJlIHNraXBwZWRcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgICsrY3VycmVudExpbmU7XG4gICAgICAgIH1cbiAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgICAgY29uc29sZS5lcnJvcignZXJhc2VMaW5lc0luUmFuZ2UgZXJyb3I6JywgZXJyKTtcbiAgICAgICAgZXJyb3JPY2N1cnJlZCA9IHRydWU7XG4gICAgfVxuICAgIC8vIENsb3NlIHRoZSByZWFkIHN0cmVhbVxuICAgIHJsLmNsb3NlKCk7XG4gICAgZmlsZVN0cmVhbS5jbG9zZSgpO1xuICAgIC8vIENsb3NlIHRoZSB3cml0ZSBzdHJlYW1cbiAgICB3cml0ZVN0cmVhbS5lbmQoKTtcbiAgICAvLyBJZiBhbiBlcnJvciBvY2N1cnJlZCwgZGVsZXRlIHRoZSB0ZW1wb3JhcnkgZmlsZVxuICAgIGlmIChlcnJvck9jY3VycmVkKSB7XG4gICAgICAgIGZzLnVubGlua1N5bmMoZmlsZW5hbWUgKyAnLnRtcCcpO1xuICAgICAgICB0aHJvdyBuZXcgRXJyb3IoJ0ZhaWxlZCB0byBlcmFzZSBsaW5lcyBpbiB0aGUgc3BlY2lmaWVkIHJhbmdlLicpO1xuICAgIH1cbiAgICAvLyBSZXBsYWNlIHRoZSBvcmlnaW5hbCBmaWxlIHdpdGggdGhlIG1vZGlmaWVkIHRlbXBvcmFyeSBmaWxlXG4gICAgaWYgKG1vZGlmaWVkKSB7XG4gICAgICAgIGZzLnJlbmFtZVN5bmMoZmlsZW5hbWUgKyAnLnRtcCcsIGZpbGVuYW1lKTtcblxuICAgICAgICBhd2FpdCBhc3NldE1hbmFnZXIucmVpbXBvcnRBc3NldChkYlVSTCk7XG5cbiAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgfSBlbHNlIHtcbiAgICAgICAgZnMudW5saW5rU3luYyhmaWxlbmFtZSArICcudG1wJyk7XG4gICAgICAgIHRocm93IG5ldyBFcnJvcignTm8gbGluZXMgd2VyZSBlcmFzZWQuIFBsZWFzZSBjaGVjayB0aGUgc3BlY2lmaWVkIHJhbmdlLicpO1xuICAgIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGZpbmRUZXh0T2NjdXJyZW5jZXNJbkZpbGUoXG4gICAgZmlsZW5hbWU6IHN0cmluZywgdGFyZ2V0VGV4dDogc3RyaW5nKTogbnVtYmVyIHtcbiAgICAvLyBTaW1wbGUgc3RyaW5nIHNlYXJjaCB0byBjb3VudCBvY2N1cnJlbmNlc1xuICAgIGNvbnN0IHNlYXJjaFN0ckxlbiA9IHRhcmdldFRleHQubGVuZ3RoO1xuXG4gICAgLy8gUmVhZCB0aGUgZW50aXJlIGZpbGUgY29udGVudCBhcyBhIHN0cmluZ1xuICAgIGNvbnN0IHN0ciA9IGZzLnJlYWRGaWxlU3luYyhmaWxlbmFtZSwgJ3V0ZjgnKTtcblxuICAgIGxldCBpbmRleCA9IC0xO1xuICAgIGxldCBzdGFydEluZGV4ID0gMDtcbiAgICBsZXQgY291bnQgPSAwO1xuICAgIHdoaWxlICgoaW5kZXggPSBzdHIuaW5kZXhPZih0YXJnZXRUZXh0LCBzdGFydEluZGV4KSkgPiAtMSkge1xuICAgICAgICArK2NvdW50O1xuICAgICAgICBzdGFydEluZGV4ID0gaW5kZXggKyBzZWFyY2hTdHJMZW47XG4gICAgfVxuICAgIHJldHVybiBjb3VudDtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlcGxhY2VUZXh0SW5GaWxlKFxuICAgIGRiVVJMOiBzdHJpbmcsIGZpbGVUeXBlOiBzdHJpbmcsIHRhcmdldFRleHQ6IHN0cmluZywgcmVwbGFjZW1lbnRUZXh0OiBzdHJpbmcsIHJlZ2V4OiBib29sZWFuKTogUHJvbWlzZTxib29sZWFuPiB7XG4gICAgY29uc3QgZmlsZW5hbWUgPSBnZXRTY3JpcHRGaWxlbmFtZShkYlVSTCwgZmlsZVR5cGUpO1xuXG4gICAgbGV0IGNvdW50ID0gMDtcbiAgICBpZiAocmVnZXgpIHtcbiAgICAgICAgLy8gRmlyc3QsIGNvdW50IG9jY3VycmVuY2VzXG4gICAgICAgIGNvbnN0IHJlc3VsdHMgPSBhd2FpdCByZXBsYWNlSW5GaWxlKHtcbiAgICAgICAgICAgIGZpbGVzOiBmaWxlbmFtZSxcbiAgICAgICAgICAgIGZyb206IG5ldyBSZWdFeHAodGFyZ2V0VGV4dCwgJ2cnKSwgLy8gR2xvYmFsIHJlcGxhY2VcbiAgICAgICAgICAgIHRvOiByZXBsYWNlbWVudFRleHQsXG4gICAgICAgICAgICBjb3VudE1hdGNoZXM6IHRydWUsXG4gICAgICAgICAgICBkcnk6IHRydWUsIC8vIERyeSBydW4gdG8gY291bnQgbWF0Y2hlcyBmaXJzdFxuICAgICAgICB9KTtcbiAgICAgICAgZm9yIChjb25zdCByZXN1bHQgb2YgcmVzdWx0cykge1xuICAgICAgICAgICAgaWYgKHJlc3VsdC5udW1NYXRjaGVzKSB7XG4gICAgICAgICAgICAgICAgY291bnQgKz0gcmVzdWx0Lm51bU1hdGNoZXM7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgICBjb3VudCA9IGZpbmRUZXh0T2NjdXJyZW5jZXNJbkZpbGUoZmlsZW5hbWUsIHRhcmdldFRleHQpO1xuICAgIH1cblxuICAgIGlmIChjb3VudCA+IDEpIHtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBNdWx0aXBsZSAoJHtjb3VudH0pIG9jY3VycmVuY2VzIGZvdW5kLiBGaWxlIGlzIG5vdCBjaGFuZ2VkLmApO1xuICAgIH1cblxuICAgIGlmIChjb3VudCA9PSAxKSB7XG4gICAgICAgIGNvbnN0IHJlc3VsdHMgPSBhd2FpdCByZXBsYWNlSW5GaWxlKHtcbiAgICAgICAgICAgIGZpbGVzOiBmaWxlbmFtZSxcbiAgICAgICAgICAgIGZyb206IHJlZ2V4XG4gICAgICAgICAgICAgICAgPyBuZXcgUmVnRXhwKHRhcmdldFRleHQsICdnJykgLy8gR2xvYmFsIHJlcGxhY2VcbiAgICAgICAgICAgICAgICA6IHRhcmdldFRleHQsIC8vIEZpcnN0IG9jY3VycmVuY2VcbiAgICAgICAgICAgIHRvOiByZXBsYWNlbWVudFRleHQsXG4gICAgICAgIH0pO1xuXG4gICAgICAgIGF3YWl0IGFzc2V0TWFuYWdlci5yZWltcG9ydEFzc2V0KGRiVVJMKTtcblxuICAgICAgICByZXR1cm4gcmVzdWx0cy5zb21lKHJlc3VsdCA9PiByZXN1bHQuaGFzQ2hhbmdlZCk7XG4gICAgfVxuICAgIHRocm93IG5ldyBFcnJvcignTm8gb2NjdXJyZW5jZXMgZm91bmQuIEZpbGUgaXMgbm90IGNoYW5nZWQuJyk7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBxdWVyeUxpbmVzSW5GaWxlKFxuICAgIGRiVVJMOiBzdHJpbmcsIGZpbGVUeXBlOiBzdHJpbmcsIHN0YXJ0TGluZTogbnVtYmVyLCBsaW5lQ291bnQ6IG51bWJlcik6IFByb21pc2U8c3RyaW5nPiB7XG4gICAgLS1zdGFydExpbmU7IC8vIENvbnZlcnQgdG8gemVyby1iYXNlZCBpbmRleFxuXG4gICAgaWYgKHN0YXJ0TGluZSA8IDApIHtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKCdTdGFydCBsaW5lIG11c3QgYmUgbm9uLW5lZ2F0aXZlLicpO1xuICAgIH1cbiAgICBpZiAobGluZUNvdW50ID09PSAwKSB7XG4gICAgICAgIHRocm93IG5ldyBFcnJvcignTGluZSBjb3VudCBtdXN0IGJlIGdyZWF0ZXIgdGhhbiB6ZXJvIG9yIG5lZ2F0aXZlIGZvciBhbGwgbGluZXMuJyk7XG4gICAgfVxuXG4gICAgY29uc3QgZmlsZW5hbWUgPSBnZXRTY3JpcHRGaWxlbmFtZShkYlVSTCwgZmlsZVR5cGUpO1xuXG4gICAgY29uc3QgZmlsZVN0cmVhbSA9IGZzLmNyZWF0ZVJlYWRTdHJlYW0oZmlsZW5hbWUpO1xuICAgIGNvbnN0IHJsID0gcmVhZGxpbmUuY3JlYXRlSW50ZXJmYWNlKHtcbiAgICAgICAgaW5wdXQ6IGZpbGVTdHJlYW0sXG4gICAgICAgIGNybGZEZWxheTogSW5maW5pdHlcbiAgICB9KTtcblxuICAgIGxldCBjb250ZW50OiBzdHJpbmcgPSAnJztcbiAgICBsZXQgY3VycmVudExpbmUgPSAwO1xuICAgIGZvciBhd2FpdCAoY29uc3QgbGluZSBvZiBybCkge1xuICAgICAgICBpZiAoY3VycmVudExpbmUgPj0gc3RhcnRMaW5lICYmIChjdXJyZW50TGluZSA8IHN0YXJ0TGluZSArIGxpbmVDb3VudCB8fCBsaW5lQ291bnQgPCAwKSkge1xuICAgICAgICAgICAgY29udGVudCA9IGNvbnRlbnQuY29uY2F0KGAke2N1cnJlbnRMaW5lICsgMX1cXHQke2xpbmV9YCArIEVPTCk7XG4gICAgICAgIH1cbiAgICAgICAgKytjdXJyZW50TGluZTtcbiAgICB9XG5cbiAgICAvLyBDbG9zZSB0aGUgcmVhZCBzdHJlYW1cbiAgICBybC5jbG9zZSgpO1xuICAgIGZpbGVTdHJlYW0uY2xvc2UoKTtcblxuICAgIHJldHVybiBjb250ZW50O1xufVxuIl19