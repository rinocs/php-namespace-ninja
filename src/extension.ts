import * as vscode from 'vscode';
import * as path from 'path';
import { NamespaceManager, ReferenceManager } from './phpUtils';

/**
 * Activates the extension.
 * This is called when the first PHP file is opened.
 */
export function activate(context: vscode.ExtensionContext) {
    console.log('PHP Namespace Ninja is now active!');

    // Manual refactor command
    let manualRefactor = vscode.commands.registerCommand(
        'php-namespace-ninja.manualRefactor',
        async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showErrorMessage('No active editor found');
                return;
            }

            if (editor.document.languageId !== 'php') {
                vscode.window.showErrorMessage('This command only works with PHP files');
                return;
            }

            await refactorNamespace(editor.document);
        }
    );

    // Watcher for moved files
    const fileWatcher = vscode.workspace.createFileSystemWatcher('**/*.php');

    // Handle file rename/move
    fileWatcher.onDidCreate(async (uri) => {
        const config = vscode.workspace.getConfiguration('phpNamespaceNinja');
        if (!config.get('autoRefactorOnMove')) {
            return;
        }

        // Ignore files in vendor or node_modules
        if (uri.fsPath.includes(`${path.sep}vendor${path.sep}`) || uri.fsPath.includes(`${path.sep}node_modules${path.sep}`)) {
            return;
        }

        // Wait a bit to allow the filesystem to stabilize
        setTimeout(async () => {
            try {
                const document = await vscode.workspace.openTextDocument(uri);
                if (document.getText().trim().length > 0) {
                    await refactorNamespace(document);
                }
            } catch (error) {
                console.error('Error opening moved file:', error);
            }
        }, 1000);
    });

    context.subscriptions.push(manualRefactor, fileWatcher);
}

/**
 * Performs the namespace refactoring on a specific document.
 * This updates the namespace declaration in the file itself and
 * optionally updates all references in the workspace.
 */
async function refactorNamespace(document: vscode.TextDocument) {
    const config = vscode.workspace.getConfiguration('phpNamespaceNinja');
    const srcRoot = config.get<string>('srcRoot') || 'src';
    const updateReferences = config.get<boolean>('updateReferences') !== false;
    const promptBeforeRefactor = config.get<boolean>('promptBeforeRefactor') !== false;
    const namespacePrefix = config.get<string>('namespacePrefix') || '';

    const filePath = document.uri.fsPath;
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);

    if (!workspaceFolder) {
        vscode.window.showErrorMessage('No workspace folder found');
        return;
    }

    // Ignore files in vendor or node_modules
    const relativePath = path.relative(workspaceFolder.uri.fsPath, filePath);
    const pathParts = relativePath.split(path.sep);
    if (pathParts.some(part => part === 'vendor' || part === 'node_modules')) {
        return;
    }

    // Calculate new namespace
    const newNamespace = NamespaceManager.pathToNamespace(filePath, workspaceFolder.uri.fsPath, srcRoot, namespacePrefix);
    const className = getClassNameFromFile(document.getText());

    if (!className) {
        vscode.window.showWarningMessage('No class found in file');
        return;
    }

    // Get old namespace
    const oldNamespace = getCurrentNamespace(document.getText());
    const oldFullClassName = oldNamespace ? `${oldNamespace}\\${className}` : className;
    const newFullClassName = newNamespace ? `${newNamespace}\\${className}` : className;

    if (oldFullClassName === newFullClassName) {
        return;
    }

    if (promptBeforeRefactor) {
        const answer = await vscode.window.showInformationMessage(
            `Refactor namespace for ${className} to ${newNamespace || '(root)'}?`,
            'Yes', 'No'
        );
        if (answer !== 'Yes') {
            return;
        }
    }

    // Update namespace in current file first
    const edit = new vscode.WorkspaceEdit();
    const newContent = updateNamespaceInFile(document.getText(), newNamespace);

    edit.replace(
        document.uri,
        new vscode.Range(
            document.lineAt(0).range.start,
            document.lineAt(document.lineCount - 1).range.end
        ),
        newContent
    );

    await vscode.workspace.applyEdit(edit);

    // Update references in other files after namespace is applied
    if (updateReferences) {
        await updateReferencesInWorkspace(
            workspaceFolder.uri.fsPath,
            oldFullClassName,
            newFullClassName,
            promptBeforeRefactor
        );
    }

    vscode.window.showInformationMessage(
        `Namespace updated: ${newNamespace || '(root)'}`
    );
}

function getCurrentNamespace(content: string): string | null {
    const namespaceRegex = /^[ \t]*namespace\s+([\w\\]+)\s*;/m;
    const match = content.match(namespaceRegex);
    return match ? match[1] : null;
}

function getClassNameFromFile(content: string): string | null {
    const classRegex = /^[ \t]*(?:abstract\s+|final\s+|readonly\s+)*(?:class|interface|trait|enum)\s+(\w+)/m;
    const match = content.match(classRegex);
    return match ? match[1] : null;
}

function updateNamespaceInFile(content: string, newNamespace: string): string {
    const lines = content.split('\n');
    const namespaceRegex = /^[ \t]*namespace\s+([\w\\]+)\s*;/m;
    
    let namespaceLineIndex = -1;
    let phpTagIndex = -1;

    // Find namespace line and PHP tag
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].match(/^\s*<\?php/)) {
            phpTagIndex = i;
        }
        if (lines[i].match(namespaceRegex)) {
            namespaceLineIndex = i;
            break;
        }
    }

    if (namespaceLineIndex !== -1) {
        if (newNamespace) {
            // Update existing namespace
            lines[namespaceLineIndex] = `namespace ${newNamespace};`;
        } else {
            // Remove existing namespace declaration if new namespace is empty
            lines.splice(namespaceLineIndex, 1);
            // Clean up any extra empty lines left behind if the adjacent lines are also empty
            if (namespaceLineIndex < lines.length && lines[namespaceLineIndex].trim() === '' &&
                (namespaceLineIndex === 0 || lines[namespaceLineIndex - 1].trim() === '')) {
                lines.splice(namespaceLineIndex, 1);
            }
        }
    } else if (newNamespace) {
        // Add namespace after PHP tag
        const insertIndex = phpTagIndex !== -1 ? phpTagIndex + 1 : 0;
        
        // Remove empty lines after PHP tag
        while (insertIndex < lines.length && lines[insertIndex].trim() === '') {
            lines.splice(insertIndex, 1);
        }
        
        lines.splice(insertIndex, 0, '', `namespace ${newNamespace};`);
    }

    return lines.join('\n');
}

/**
 * Searches the entire workspace for references to the old class name and updates them.
 */
async function updateReferencesInWorkspace(
    workspacePath: string,
    oldFullClassName: string,
    newFullClassName: string,
    prompt: boolean
) {
    const files = await vscode.workspace.findFiles('**/*.php', '{**/vendor/**,**/node_modules/**}');
    
    const edit = new vscode.WorkspaceEdit();
    let totalUpdates = 0;
    let mode: 'all' | 'one-by-one' | 'cancel' | null = prompt ? null : 'all';

    const filesToUpdate: vscode.Uri[] = [];
    const fileContents = new Map<string, string>();

    // First, identify all files that need updates
    for (const file of files) {
        const document = await vscode.workspace.openTextDocument(file);
        const content = document.getText();

        const newContent = ReferenceManager.updateAllReferences(
            content,
            oldFullClassName,
            newFullClassName
        );

        if (newContent !== content) {
            filesToUpdate.push(file);
            fileContents.set(file.fsPath, newContent);
        }
    }

    if (filesToUpdate.length === 0) {
        return;
    }

    if (prompt && mode === null) {
        const selection = await vscode.window.showInformationMessage(
            `Found ${filesToUpdate.length} files referencing ${oldFullClassName}. Update them?`,
            'Update All', 'Edit One by One', 'Cancel'
        );

        if (selection === 'Update All') {
            mode = 'all';
        } else if (selection === 'Edit One by One') {
            mode = 'one-by-one';
        } else {
            return;
        }
    }

    for (const file of filesToUpdate) {
        if (mode === 'one-by-one') {
            const fileName = path.basename(file.fsPath);
            const confirm = await vscode.window.showInformationMessage(
                `Update references in ${fileName}?`,
                'Yes', 'No', 'Cancel'
            );

            if (confirm === 'Cancel') {
                break;
            }
            if (confirm !== 'Yes') {
                continue;
            }
        }

        const document = await vscode.workspace.openTextDocument(file);
        const newContent = fileContents.get(file.fsPath)!;
        
        edit.replace(
            file,
            new vscode.Range(
                document.lineAt(0).range.start,
                document.lineAt(document.lineCount - 1).range.end
            ),
            newContent
        );
        totalUpdates++;
    }

    if (edit.size > 0) {
        await vscode.workspace.applyEdit(edit);
        vscode.window.showInformationMessage(
            `Updated ${totalUpdates} files with namespace references`
        );
    }
}

export function deactivate() {}
