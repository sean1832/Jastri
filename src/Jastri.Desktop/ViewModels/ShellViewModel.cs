using System;
using System.Collections.ObjectModel;
using System.IO;
using System.Text.Json;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

public sealed class ShellViewModel : ViewModelBase, IDisposable
{
    // Windows paths ignore case, Unix paths do not.
    private static readonly StringComparison PathComparison =
        OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
    
    private DocumentViewModel? _activeDocument;
    private bool _isDesignMode;
    private SaveGuard _saveGuard = SaveGuard.Block;   // settings phase writes this

    /// <summary>
    /// The open documents, in tab order.
    /// </summary>
    public ObservableCollection<DocumentViewModel> Documents { get; } = [];
    
    /// <summary>True when at least one document is open.</summary>
    public bool HasDocument => _activeDocument is not null;
    
    /// <summary>True when the form is the only thing on screen.</summary>
    public bool IsEditMode => !_isDesignMode;
    
    /// <summary>
    /// The document the window shows, or null when every tab is closed.
    /// </summary>
    public DocumentViewModel? ActiveDocument
    {
        get => _activeDocument;
        set
        {
            if (ReferenceEquals(_activeDocument, value))
                return;
            _activeDocument = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(HasDocument));
        }
    }

    public bool IsDesignMode
    {
        get => _isDesignMode;
        set
        {
            if (_isDesignMode == value)
                return;
            _isDesignMode = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(IsEditMode));
            
            foreach (DocumentViewModel document in Documents)
            {
                document.IsDesignMode = value;
            }
        }
    }
    
    /// <summary>
    /// What a broken rule does to a save, for every open document.
    /// </summary>
    public SaveGuard SaveGuard
    {
        get => _saveGuard;
        set
        {
            if (_saveGuard == value)
                return;
            _saveGuard = value;
            RaisePropertyChanged();

            foreach (DocumentViewModel document in Documents)
            {
                document.SaveGuard = value;
            }
        }
    }

    /// <summary>
    /// Opens an empty document in a new tab and shows it.
    /// </summary>
    public DocumentViewModel NewDocument()
    {
        return AddDocument(Document.Parse("{}"));
    }
    
    /// <summary>
    /// Opens a file in a new tab and shows it. A file already open is shown instead.
    /// </summary>
    /// <param name="path">The file to read.</param>
    public DocumentViewModel OpenFile(string path)
    {
        string full = Path.GetFullPath(path);
        foreach (DocumentViewModel open in Documents)
        {
            if (open.FilePath is not null && string.Equals(open.FilePath, full, PathComparison))
            {
                ActiveDocument = open;
                return open;
            }
        }

        return AddDocument(Document.Open(full));
    }

    /// <summary>
    /// Opens a file in a new tab, or says why the file was turned away.
    /// </summary>
    /// <param name="path">The file to read.</param>
    /// <param name="refusal">Why the file was turned away, null when a tab holds it.</param>
    /// <returns>True when a tab holds the file.</returns>
    /// <remarks>A refused file adds no tab, so a bad drop leaves the shell as it was.</remarks>
    public bool TryOpenFile(string path, out string? refusal)
    {
        try
        {
            OpenFile(path);
            refusal = null;
            return true;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            refusal = $"{Path.GetFileName(path)} cannot be read.";
            return false;
        }
        catch (Exception error) when (error is JsonException or ArgumentException or NotSupportedException)
        {
            refusal = $"{Path.GetFileName(path)} is not a JSON document.";
            return false;
        }
    }

    /// <summary>
    /// Closes a tab and shows its neighbour.
    /// </summary>
    /// <param name="document">The tab to close.</param>
    public void CloseDocument(DocumentViewModel document)
    {
        int index = Documents.IndexOf(document);
        if (index < 0)
            return;

        Documents.RemoveAt(index);
        bool wasActive = ReferenceEquals(_activeDocument, document);
        document.Dispose();

        if (!wasActive)
            return;
        if (Documents.Count == 0)
        {
            ActiveDocument = null;
            return;
        }

        ActiveDocument = Documents[Math.Min(index, Documents.Count - 1)];
    }
    
    /// <summary>
    /// Moves a tab to another place in the strip.
    /// </summary>
    /// <param name="document">The tab to move.</param>
    /// <param name="toIndex">Where it lands.</param>
    /// <remarks>Strip order is view state and is never written to a file.</remarks>
    public void MoveDocument(DocumentViewModel document, int toIndex)
    {
        int from = Documents.IndexOf(document);
        if (from < 0 || toIndex < 0 || toIndex >= Documents.Count || from == toIndex)
            return;

        Documents.Move(from, toIndex);
    }

    /// <summary>
    /// Closes every tab.
    /// </summary>
    public void Dispose()
    {
        foreach (DocumentViewModel document in Documents)
        {
            document.Dispose();
        }

        Documents.Clear();
        ActiveDocument = null;
    }
    
    public DocumentViewModel AddDocument(Document document)
    {
        var form = new DocumentViewModel(document) { IsDesignMode = _isDesignMode, SaveGuard = _saveGuard };
        bool isFirstTab = Documents.Count == 0;
        Documents.Add(form);
        ActiveDocument = form;
        
        // switch to design mode when the first tab is empty.
        if (isFirstTab && form.Fields.Count == 0)
            IsDesignMode = true;
        
        return form;
    }
}