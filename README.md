# Jastri
A simple, local JSON Content Management System (CMS), designed to view, edit, and create/save content in JSON format.

## Features
- View JSON data in a navigable, clear and intuitive UI.
- Edit JSON data, including nested objects.
- Custom templates.
- Strict type checking.
- Read and Save JSON files in both ways.

## Build

Publish a `win-x64` release:
```shell
dotnet publish ./src/Jastri.Desktop/Jastri.Desktop.csproj -c Release -r win-x64
```
Artifact will reside in `artifacts/publish/Jastri.Desktop/`