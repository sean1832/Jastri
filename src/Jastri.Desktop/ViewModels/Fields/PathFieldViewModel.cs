using System;
using System.IO;
using System.Text.Json.Nodes;
using Avalonia.Media.Imaging;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// A file path stored relative to the document, with a thumbnail when the file is an image.
/// </summary>
public sealed class PathFieldViewModel: FieldViewModel, IDisposable
{
    // One decode serves both the thumbnail and the full size preview.
    private const int DecodeWidth = 1024;
    // TODO: add .avif support in V2
    private static readonly string[] ImageExtensions = [".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp"]; 
    
    private Bitmap? _image;
    private string? _decodedFrom;
    private string? _pathError;
    
    /// <summary>
    /// The decoded picture, or null when there is none to show.
    /// </summary>
    public Bitmap? Image => _image;
    
    /// <summary>
    /// True when there is a picture to show.
    /// </summary>
    public bool HasImage => _image is not null;
    
    /// <summary>True when the path cannot be used.</summary>
    public bool HasPathError => _pathError is not null;
    
    /// <summary>
    /// Creates a path field bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public PathFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
        Reload();
    }

    public string Text
    {
        get
        {
            JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
            if (node is JsonValue value && value.TryGetValue(out string? text))
                return text;
            return string.Empty;
        }
        set
        {
            // make sure the separator is always a forward slash
            string stored = value.Trim().Replace('\\', '/');
            if (Text == stored)
                return;
            Write(stored);
        }
    }
    
    /// <summary>
    /// The reason the path cannot be used, or null when it can.
    /// </summary>
    public string? PathError
    {
        get => _pathError;
        private set
        {
            if (_pathError == value)
                return;
            _pathError = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(HasPathError));
        }
    }
    
    /// <summary>
    /// The folder the file dialog should open in, or null when there is nothing to go on.
    /// </summary>
    public string? StartFolder
    {
        get
        {
            string? full = ResolveFullPath(Text);
            if (full is not null && File.Exists(full))
                return Path.GetDirectoryName(full);
            if (Document.FilePath is null)
                return null;
            return Path.GetDirectoryName(Document.FilePath);
        }
    }
    
    /// <summary>
    /// Stores a file the user picked, made relative to the document folder when it can be.
    /// </summary>
    /// <param name="fullPath">The absolute path of the picked file.</param>
    public void SetPickedFile(string fullPath)
    {
        Text = ToStoredPath(fullPath);
    }
    
    /// <inheritdoc/>
    public override void RefreshValue()
    {
        RaisePropertyChanged(nameof(Text));
        Reload();
    }
    
    /// <summary>
    /// Releases the decoded picture.
    /// </summary>
    public void Dispose()
    {
        _image?.Dispose();
        _image = null;
        _decodedFrom = null;
    }

    // ----------------HELPERS----------------
    
    private void Reload()
    {
        string text = Text;
        string? fullPath = ResolveFullPath(text);
        string? error = null;
        Bitmap? image = null;
        string? decodedFrom = null;

        if (text.Length == 0)
        {
            // nothing chosen yet, which is not a mistake
        }
        else if (Document.FilePath is null && !Path.IsPathRooted(text))
        {
            error = "Save the document first, so a relative path has a folder to start from.";
        }
        else if (fullPath is null)
        {
            error = "That is not a usable path.";
        }
        else if (!File.Exists(fullPath))
        {
            error = "File not found.";
        }
        else if (!LooksLikeImage(fullPath))
        {
            // an extension we cannot decode is a plain path, not a mistake
        }
        else if (_decodedFrom == fullPath)
        {
            image = _image;               // same file, keep the picture already decoded
            decodedFrom = _decodedFrom;
        }
        else
        {
            try
            {
                using FileStream stream = File.OpenRead(fullPath);
                image = Bitmap.DecodeToWidth(stream, DecodeWidth);
                decodedFrom = fullPath;
            }
            catch (Exception)
            {
                // the path comes from a file a person edited, so a bad decode must not crash the app
                error = "Not an image we can show.";
            }
        }

        if (!ReferenceEquals(image, _image))
        {
            _image?.Dispose();
            _image = image;
            _decodedFrom = decodedFrom;
            RaisePropertyChanged(nameof(Image));
            RaisePropertyChanged(nameof(HasImage));
        }
        PathError = error;
    }
    
    private static bool LooksLikeImage(string filepath)
    {
        string extension = Path.GetExtension(filepath);
        foreach (string known in ImageExtensions)
        {
            if (string.Equals(extension, known, StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }
    
    // The stored path is relative to the document, so the JSON survives being moved or shared.
    // A document that was never saved has no folder, so only an absolute path can resolve.
    private string? ResolveFullPath(string text)
    {
        if (text.Length == 0)
            return null;
        try
        {
            if (Path.IsPathRooted(text))
                return Path.GetFullPath(text);
            if (Document.FilePath is null)
                return null;
            string? folder = Path.GetDirectoryName(Document.FilePath);
            if (folder is null)
                return null;
            return Path.GetFullPath(Path.Combine(folder, text));
        }
        catch (ArgumentException)
        {
            return null;   // characters the file system will not take
        }
    }
    
    // A picked file is absolute. Store it relative so the JSON stays portable.
    private string ToStoredPath(string fullPath)
    {
        string forward = fullPath.Replace('\\', '/');
        if (Document.FilePath is null)
            return forward;

        string? folder = Path.GetDirectoryName(Document.FilePath);
        if (folder is null)
            return forward;

        try
        {
            string relative = Path.GetRelativePath(folder, fullPath);
            if (Path.IsPathRooted(relative))
                return forward;   // another drive cannot be reached with a relative path
            return relative.Replace('\\', '/');
        }
        catch (ArgumentException)
        {
            return forward;
        }
    }
}