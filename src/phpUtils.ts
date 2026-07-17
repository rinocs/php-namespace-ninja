import * as vscode from 'vscode';

/**
 * Utility for advanced PHP file parsing
 */
export class PhpParser {
    /**
     * Extracts all classes, interfaces, and traits from a file.
     * Only matches declarations that start at the beginning of a line (with optional whitespace)
     * to avoid commented-out declarations.
     */
    static extractDefinitions(content: string): PhpDefinition[] {
        const definitions: PhpDefinition[] = [];
        const regex = /^[ \t]*(?:abstract\s+|final\s+|readonly\s+)*(class|interface|trait|enum)\s+(\w+)/gm;
        let match;

        while ((match = regex.exec(content)) !== null) {
            definitions.push({
                type: match[1] as 'class' | 'interface' | 'trait' | 'enum',
                name: match[2]
            });
        }

        return definitions;
    }

    /**
     * Extracts all use statements
     */
    static extractUseStatements(content: string): UseStatement[] {
        const uses: UseStatement[] = [];
        const regex = /use\s+([\w\\]+)(?:\s+as\s+(\w+))?\s*;/g;
        let match;

        while ((match = regex.exec(content)) !== null) {
            uses.push({
                fullName: match[1],
                alias: match[2] || null,
                line: content.substring(0, match.index).split('\n').length - 1
            });
        }

        return uses;
    }

    /**
     * Checks if a file contains a specific use statement
     */
    static hasUseStatement(content: string, className: string): boolean {
        const useStatements = this.extractUseStatements(content);
        return useStatements.some(use => 
            use.fullName === className || 
            use.fullName.endsWith('\\' + className)
        );
    }

    /**
     * Extracts the current namespace from a file
     */
    static extractNamespace(content: string): string | null {
        const match = content.match(/^[ \t]*namespace\s+([\w\\]+)\s*;/m);
        return match ? match[1] : null;
    }

    /**
     * Checks if the file has correct PSR-4 structure
     */
    static isPsr4Compliant(
        filePath: string, 
        namespace: string, 
        className: string
    ): boolean {
        const expectedPath = namespace.replace(/\\/g, '/') + '/' + className + '.php';
        return filePath.endsWith(expectedPath);
    }
}

/**
 * Handles namespace operations
 */
export class NamespaceManager {
    /**
     * Converts a file path to a namespace
     */
    static pathToNamespace(
        filePath: string,
        rootPath: string,
        srcRoot: string,
        prefix: string = ''
    ): string {
        const relativePath = filePath.replace(rootPath, '').replace(/^[\/\\]/, '');
        const parts = relativePath.split(/[\/\\]/).filter(p => p.length > 0);

        // Split the srcRoot parameter itself by potential directory separators to match fully
        const srcRootParts = srcRoot.split(/[\/\\]/).filter(p => p.length > 0).map(p => p.toLowerCase());

        let srcIndex = -1;
        if (srcRootParts.length > 0) {
            for (let i = 0; i <= parts.length - srcRootParts.length; i++) {
                let matches = true;
                for (let j = 0; j < srcRootParts.length; j++) {
                    if (parts[i + j].toLowerCase() !== srcRootParts[j]) {
                        matches = false;
                        break;
                    }
                }
                if (matches) {
                    srcIndex = i + srcRootParts.length - 1;
                    break;
                }
            }
        }

        if (srcIndex === -1) {
            return prefix;
        }

        const namespaceParts = parts
            .slice(srcIndex + 1, -1)
            .filter(p => p.length > 0)
            .map(p => this.capitalize(p));

        const namespace = namespaceParts.join('\\');

        if (prefix && namespace) {
            return `${prefix}\\${namespace}`;
        }
        return prefix || namespace;
    }

    /**
     * Capitalizes the first letter
     */
    private static capitalize(str: string): string {
        return str.charAt(0).toUpperCase() + str.slice(1);
    }

    /**
     * Validates a namespace
     */
    static isValidNamespace(namespace: string): boolean {
        if (!namespace) {
            return true; // Empty namespace is valid (root)
        }
        return /^[A-Z][a-zA-Z0-9_]*(\\[A-Z][a-zA-Z0-9_]*)*$/.test(namespace);
    }
}

/**
 * Handles references between files
 */
export class ReferenceManager {
    /**
     * Finds all files using a specific class
     */
    static async findReferences(
        className: string,
        workspacePath: string
    ): Promise<vscode.Uri[]> {
        const files = await vscode.workspace.findFiles(
            '**/*.php',
            '**/vendor/**'
        );

        const references: vscode.Uri[] = [];

        for (const file of files) {
            const document = await vscode.workspace.openTextDocument(file);
            const content = document.getText();

            if (this.hasAnyReference(content, className)) {
                references.push(file);
            }
        }

        return references;
    }

    /**
     * Checks if a file contains any kind of reference to the class
     */
    static hasAnyReference(content: string, className: string): boolean {
        // 1. use statements
        if (PhpParser.hasUseStatement(content, className)) {
            return true;
        }

        // 2. FQCN with leading backslash (e.g. \Models\User)
        // Ensure not preceded by backslash and followed by a non-identifier character or EOF
        const fqcnPattern = new RegExp(`\\\\${this.escapeRegex(className)}(?:[^a-zA-Z0-9_\\\\]|$)`);
        if (fqcnPattern.test(content)) {
            return true;
        }

        // 3. new/instanceof/extends/implements
        const usagePattern = new RegExp(
            `\\b(new|instanceof|extends|implements)\\s+${this.escapeRegex(className)}(?:[^a-zA-Z0-9_\\\\]|$)`
        );
        if (usagePattern.test(content)) {
            return true;
        }

        // 4. In strings (e.g., dependency injection, e.g. 'Models\User')
        const stringPattern = new RegExp(`['"]${this.escapeRegex(className)}['"]`);
        if (stringPattern.test(content)) {
            return true;
        }

        // 5. Static calls (e.g., User::foo())
        const staticPattern = new RegExp(`(?<!\\$[a-zA-Z0-9_]*|\\\\|\\w)${this.escapeRegex(className)}::`);
        if (staticPattern.test(content)) {
            return true;
        }

        return false;
    }

    /**
     * Updates all types of references in a file
     */
    static updateAllReferences(
        content: string,
        oldClassName: string,
        newClassName: string
    ): string {
        let updated = content;

        // 1. use statements
        updated = this.updateUseStatement(updated, oldClassName, newClassName);

        // 2. FQCN with leading backslash (\Models\User)
        updated = this.updateFqcnReferences(updated, oldClassName, newClassName);

        // 3. General code references (new, instanceof, extends, implements, strings, type hints, etc.)
        updated = this.updateCodeReferences(updated, oldClassName, newClassName);

        return updated;
    }

    /**
     * Updates a use statement in a file
     */
    static updateUseStatement(
        content: string,
        oldClassName: string,
        newClassName: string
    ): string {
        const regex = new RegExp(
            `use\\s+${this.escapeRegex(oldClassName)}(\\s+as\\s+\\w+)?\\s*;`,
            'g'
        );

        return content.replace(regex, (match, alias) => {
            return `use ${newClassName}${alias || ''};`;
        });
    }

    /**
     * Updates FQCN with leading backslash
     */
    static updateFqcnReferences(
        content: string,
        oldClassName: string,
        newClassName: string
    ): string {
        // Pattern: \Models\User followed by non-identifier or EOF
        const regex = new RegExp(
            `\\\\${this.escapeRegex(oldClassName)}($|[^a-zA-Z0-9_\\\\])`,
            'g'
        );

        return content.replace(regex, `\\${newClassName}$1`);
    }

    /**
     * Updates generic references in code (excluding already handled FQCNs with leading backslash)
     */
    static updateCodeReferences(
        content: string,
        oldClassName: string,
        newClassName: string
    ): string {
        // Lookbehind for:
        // - NO leading backslash
        // - NO leading word character
        // - NO dollar sign (which indicates variable name e.g. $User)
        // Lookahead for NO identifier char.
        // Matches: " Models\User ", "new Models\User", "implements Models\User", "'Models\User'"
        // Does NOT match: "\Models\User" (handled by FQCN), "MyModels\User", "$User"

        const regex = new RegExp(
            `(?<![a-zA-Z0-9_\\\\\\$])${this.escapeRegex(oldClassName)}(?![a-zA-Z0-9_\\\\])`,
            'g'
        );

        return content.replace(regex, newClassName);
    }

    private static escapeRegex(str: string): string {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

/**
 * Validator for refactoring operations
 */
export class RefactoringValidator {
    /**
     * Validates that a refactoring is safe
     */
    static async validate(
        oldNamespace: string,
        newNamespace: string,
        className: string
    ): Promise<ValidationResult> {
        const errors: string[] = [];
        const warnings: string[] = [];

        // Validate the new namespace
        if (!NamespaceManager.isValidNamespace(newNamespace)) {
            errors.push(`The namespace "${newNamespace}" is not valid according to PSR-4`);
        }

        // Check for conflicts
        const oldFullName = oldNamespace ? `${oldNamespace}\\${className}` : className;
        const newFullName = newNamespace ? `${newNamespace}\\${className}` : className;

        if (oldFullName === newFullName) {
            warnings.push('The namespace has not changed');
        }

        return {
            isValid: errors.length === 0,
            errors,
            warnings
        };
    }
}

// Interfaces
interface PhpDefinition {
    type: 'class' | 'interface' | 'trait'| 'enum';
    name: string;
}

interface UseStatement {
    fullName: string;
    alias: string | null;
    line: number;
}

interface ValidationResult {
    isValid: boolean;
    errors: string[];
    warnings: string[];
}

export { PhpDefinition, UseStatement, ValidationResult };