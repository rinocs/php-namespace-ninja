# PHP Namespace Ninja

VSCode extension that automates PHP namespace refactoring when you move files and folders.

## Features

- ✅ **Automatic Refactoring**: Automatically updates namespaces when you move PHP files.
- ✅ **Complete Reference Update**: Updates **ALL** types of references in other files:
  - `use` statements (with and without aliases)
  - Absolute FQCN (`\Models\User::foo()`)
  - Static calls (`Models\User::method()`)
  - `new`, `instanceof`, `extends`, `implements` keywords
  - String references (dependency injection, reflection, config)
- ✅ **Confirmation Prompts**: Ask for confirmation before refactoring, with options to "Update All", "Edit One by One", or "Cancel".
- ✅ **Manual Command**: Ability to update the namespace manually via command palette.
- ✅ **Configurable**: Customize behavior to suit your needs.

## Usage

### Automatic Refactoring

When you move a PHP file from one folder to another, the extension:

1. Calculates the new namespace based on the file path.
2. Updates the `namespace` declaration in the file.
3. Updates **ALL** types of references in other files within the project.

**Example:**

```
Before: src/Models/User.php      → namespace Models;
After:  src/Services/Auth/User.php → namespace Services\Auth;
```

**Automatically updated references:**

```php
// Use statements
use Models\User;  →  use Services\Auth\User;

// Absolute FQCN
\Models\User::all()  →  \Services\Auth\User::all()

// new/instanceof
new Models\User()  →  new Services\Auth\User()
$x instanceof Models\User  →  $x instanceof Services\Auth\User

// In strings (DI, Reflection, Config)
'Models\User'  →  'Services\Auth\User'
```


### Manual Command

You can also manually update the namespace:

1. Open a PHP file.
2. Press `Ctrl+Shift+P` (or `Cmd+Shift+P` on Mac).
3. Search for "PHP: Refactor Ninja".
4. Press Enter.

## Configuration

Open VSCode settings and search for "PHP Namespace Ninja":

### `phpNamespaceNinja.autoRefactorOnMove`

- **Type**: boolean
- **Default**: `true`
- **Description**: Enables automatic refactoring when moving files.

### `phpNamespaceNinja.srcRoot`

- **Type**: string
- **Default**: `"src"`
- **Description**: Root directory for namespaces (e.g., `src`, `app`).

### `phpNamespaceNinja.updateReferences`

- **Type**: boolean
- **Default**: `true`
- **Description**: Automatically updates references in other files.

### `phpNamespaceNinja.promptBeforeRefactor`

- **Type**: boolean
- **Default**: `true`
- **Description**: Prompt for confirmation before refactoring namespaces and references.

## settings.json configuration example

```json
{
  "phpNamespaceNinja.autoRefactorOnMove": true,
  "phpNamespaceNinja.srcRoot": "app",
  "phpNamespaceNinja.updateReferences": true,
  "phpNamespaceNinja.promptBeforeRefactor": true
}
```

## How It Works

The extension:

1. Monitors all `.php` files in the workspace.
2. When a file is moved (created at a new location):
   - Calculates the correct namespace based on the path.
   - Updates or creates the `namespace` declaration.
   - Searches for all files importing the moved class.
   - Updates `use` statements and other references in those files.

## Supported Project Structure

The extension works best with projects structured like:

```
project/
├── src/           (or app/)
│   ├── Models/
│   │   └── User.php
│   ├── Controllers/
│   │   └── UserController.php
│   └── Services/
│       └── AuthService.php
├── vendor/
└── composer.json
```

## Development

### Prerequisites

- Node.js
- npm
- Visual Studio Code

### Setup

```bash
# Clone the repository
git clone https://github.com/rinocs/php-namespace-ninja.git

# Install dependencies
npm install

# Compile
npm run compile

# Debug
Press F5 in VSCode to open a new Extension Development window
```

## Roadmap

- [ ] Support for custom PSR-4 autoloading
- [ ] Handling namespaces with aliases
- [ ] Refactoring of static methods
- [ ] Support for monorepos with multiple src roots
- [ ] Integration with Composer to read PSR-4 mappings

## Contributing

Contributions are welcome! If you find a bug or have a feature request, please open an issue. If you'd like to contribute code, please:

1. Fork the repository.
2. Create a new branch for your feature or bugfix.
3. Commit your changes with clear, descriptive messages.
4. Push your branch and open a Pull Request.

## License

MIT

## Author

Riccardo Nocella (rinocs)
