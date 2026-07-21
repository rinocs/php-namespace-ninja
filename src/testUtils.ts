import * as assert from 'assert';
import { PhpParser, NamespaceManager, ReferenceManager } from './phpUtils';

// Since we cannot easily import vscode in standalone node execution, we mock the required parts.
// However, the phpUtils functions being tested here do not depend on vscode APIs except for findReferences.
// So we can safely test PhpParser, NamespaceManager, and the reference conversion utilities.

function testExtractDefinitions() {
    console.log('Testing extractDefinitions...');
    const content = `
    // class CommentedClass {}
    /* interface BlockCommentedInterface {} */
    class RealClass {}
    abstract class AbstractClass {}
    final class FinalClass {}
    readonly class ReadOnlyClass {}
    interface RealInterface {}
    trait RealTrait {}
    enum RealEnum {}
    `;
    const defs = PhpParser.extractDefinitions(content);
    assert.strictEqual(defs.length, 7);
    assert.deepStrictEqual(defs, [
        { type: 'class', name: 'RealClass' },
        { type: 'class', name: 'AbstractClass' },
        { type: 'class', name: 'FinalClass' },
        { type: 'class', name: 'ReadOnlyClass' },
        { type: 'interface', name: 'RealInterface' },
        { type: 'trait', name: 'RealTrait' },
        { type: 'enum', name: 'RealEnum' }
    ]);
    console.log('✔ extractDefinitions passed!');
}

function testExtractUseStatements() {
    console.log('Testing extractUseStatements...');
    const content = `
    use Foo\\Bar;
    use Bar\\Baz as Alias;
    `;
    const uses = PhpParser.extractUseStatements(content);
    assert.strictEqual(uses.length, 2);
    assert.deepStrictEqual(uses[0], { fullName: 'Foo\\Bar', alias: null, line: 1 });
    assert.deepStrictEqual(uses[1], { fullName: 'Bar\\Baz', alias: 'Alias', line: 2 });
    console.log('✔ extractUseStatements passed!');
}

function testExtractNamespace() {
    console.log('Testing extractNamespace...');
    const content1 = `
    // namespace Commented;
    namespace RealNamespace\\Foo;
    `;
    assert.strictEqual(PhpParser.extractNamespace(content1), 'RealNamespace\\Foo');

    const content2 = `
    namespace Empty;
    `;
    assert.strictEqual(PhpParser.extractNamespace(content2), 'Empty');
    console.log('✔ extractNamespace passed!');
}

function testPathToNamespace() {
    console.log('Testing pathToNamespace...');
    const root = '/workspace/project';

    // Simple case
    let ns = NamespaceManager.pathToNamespace(
        '/workspace/project/src/Models/User.php',
        root,
        'src'
    );
    assert.strictEqual(ns, 'Models');

    // Case insensitive srcRoot match
    ns = NamespaceManager.pathToNamespace(
        '/workspace/project/SRC/Models/User.php',
        root,
        'src'
    );
    assert.strictEqual(ns, 'Models');

    // Nested directories match in srcRoot
    ns = NamespaceManager.pathToNamespace(
        '/workspace/project/src/custom/Models/User.php',
        root,
        'src/custom'
    );
    assert.strictEqual(ns, 'Models');

    // Prefix match
    ns = NamespaceManager.pathToNamespace(
        '/workspace/project/src/custom/Models/User.php',
        root,
        'src/custom',
        'App'
    );
    assert.strictEqual(ns, 'App\\Models');

    console.log('✔ pathToNamespace passed!');
}

function testHasAnyReference() {
    console.log('Testing hasAnyReference...');

    // 1. Static call but with variable preceding
    assert.strictEqual(ReferenceManager.hasAnyReference('echo $User::foo();', 'User'), false);
    assert.strictEqual(ReferenceManager.hasAnyReference('echo User::foo();', 'User'), true);

    // 2. Variable lookalike
    assert.strictEqual(ReferenceManager.hasAnyReference('echo $User;', 'User'), false);

    // 3. True reference
    assert.strictEqual(ReferenceManager.hasAnyReference('new User()', 'User'), true);
    assert.strictEqual(ReferenceManager.hasAnyReference('use Models\\User;', 'User'), true);

    console.log('✔ hasAnyReference passed!');
}

function testUpdateCodeReferences() {
    console.log('Testing updateCodeReferences...');

    // Should NOT replace variables
    const content = 'echo $User; echo User::foo();';
    const updated = ReferenceManager.updateCodeReferences(content, 'User', 'Services\\User');
    assert.strictEqual(updated, 'echo $User; echo Services\\User::foo();');

    console.log('✔ updateCodeReferences passed!');
}

function runAll() {
    console.log('--- RUNNING PHP UTILS UNIT TESTS ---');
    testExtractDefinitions();
    testExtractUseStatements();
    testExtractNamespace();
    testPathToNamespace();
    testHasAnyReference();
    testUpdateCodeReferences();
    console.log('--- ALL TESTS PASSED SUCCESSFULLY ---');
}

runAll();
