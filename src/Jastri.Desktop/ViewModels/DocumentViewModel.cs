using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Globalization;
using System.IO;
using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Desktop.ViewModels;

public sealed class DocumentViewModel: ViewModelBase, IDisposable
{
    private readonly Document _document;
    private readonly SchemaEditor _editor;
    private readonly FieldDesigner _designer;
    private readonly DocumentTree _tree;
    private readonly PointerLabels _labels;
    private readonly Dictionary<string, FieldViewModel> _fieldsByPointer = [];
    private readonly HashSet<string> _openFolds = new HashSet<string>(StringComparer.Ordinal);
    private bool _building;
    private string _currentPointer = string.Empty;
    private string _leafLabel = string.Empty;
    private bool _isDesignMode;
    private string _notice = string.Empty;
    private FieldSettingsViewModel? _settings;
    private SaveGuard _saveGuard = SaveGuard.Block;

    // The field schema a caption write is landing on, or null. An insert and a remove report
    // the container, so the change alone cannot tell a caption from a shape edit.
    private string? _captionWrite;

    // The cosmetic keywords the form redraws in place. A caption is typed, so a rebuild per
    // keystroke would stall it. The rest are clicked once and take the ordinary rebuild.
    private static readonly string[] CaptionKeywords = ["title", "description"];

    /// <summary>
    /// The pointer of the row the form is showing. Empty means the whole document.
    /// </summary>
    public string CurrentPointer => _currentPointer;
    
    /// <summary>
    /// True when the form is showing one row rather than the whole document.
    /// </summary>
    public bool IsZoomed => _currentPointer.Length > 0;
    
    /// <summary>
    /// The file the document came from, or null when it was never saved.
    /// </summary>
    public string? FilePath => _document.FilePath;
    
    /// <summary>True when the document has edits that are not saved.</summary>
    public bool IsDirty => _document.IsDirty;

    /// <summary>True when there is an edit to take back.</summary>
    public bool CanUndo => _document.CanUndo;

    /// <summary>True when there is an edit to put back.</summary>
    public bool CanRedo => _document.CanRedo;
    
    /// <summary>True when a field is picked, so the settings panel has something to show.</summary>
    public bool HasSettings => _settings is not null;

    /// <summary>Why the last action was refused, empty when nothing was refused.</summary>
    public string Notice
    {
        get => _notice;
        private set
        {
            if (_notice == value)
                return;
            _notice = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>
    /// The steps above the shown row, oldest first. Empty at the root.
    /// </summary>
    public ObservableCollection<CrumbViewModel> Crumbs { get; } = [];
    
    /// <summary>
    /// The fields shown in the form, in schema order.
    /// </summary>
    public ObservableCollection<FieldViewModel> Fields { get; } = [];
    
    /// <summary>
    /// Every broken rule in the document, in document order.
    /// </summary>
    public ObservableCollection<ProblemViewModel> Problems { get; } = [];

    /// <summary>What a broken rule does to a save. Pushed down by the shell.</summary>
    public SaveGuard SaveGuard
    {
        get => _saveGuard;
        internal set
        {
            if (_saveGuard == value)
                return;
            _saveGuard = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(CanSave));
            RaisePropertyChanged(nameof(NeedsSaveConfirm));
        }
    }
    
    /// <summary>True when the save doors are live. Only Block ever closes them.</summary>
    public bool CanSave => _saveGuard != SaveGuard.Block || Problems.Count == 0;

    /// <summary>True when the user has to agree before the file is written.</summary>
    /// <remarks>Asking needs a window, so the view answers this one. Save only holds the Block door.</remarks>
    public bool NeedsSaveConfirm => _saveGuard == SaveGuard.Warn && Problems.Count > 0;
    
    // The problems panel already names every broken rule, so the status bar only points at it.
    internal const string SaveRefusal = "Fix the problems before saving.";
    
    /// <summary>
    /// The explorer rows, in file order, with the children of every open row listed under it.
    /// </summary>
    public ObservableCollection<TreeNodeViewModel> Nodes => _tree.Nodes;

    /// <summary>
    /// Builds the form for a document and starts listening for changes.
    /// </summary>
    /// <param name="document">The document to edit.</param>
    public DocumentViewModel(Document document)
    {
        _document = document;
        _editor = new SchemaEditor(document);
        _designer = new FieldDesigner(document, _editor);
        _tree = new DocumentTree(document);
        _labels = new PointerLabels(document);
        BuildFields();
        RefreshProblems();
        _tree.Build();
        _document.Changed += OnDocumentChanged;
    }
    
    /// <summary>
    /// The file name shown above the form.
    /// </summary>
    public string FileName
    {
        get
        {
            if (_document.FilePath is null)
                return "Untitled";
            return Path.GetFileName(_document.FilePath);
        }
    }

    /// <summary>
    /// The name of the shown row, used as the heading. The file name at the root.
    /// </summary>
    public string LeafLabel
    {
        get => _leafLabel;
        private set
        {
            if (_leafLabel == value)
                return;
            _leafLabel = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>True when the authoring tools are on screen.</summary>
    /// <remarks>App wide, so the mode does not change when the user picks another tab.</remarks>
    public bool IsDesignMode
    {
        get => _isDesignMode;
        set
        {
            if (_isDesignMode == value)
                return;
            _isDesignMode = value;
            RaisePropertyChanged();
            _tree.IsDesignMode = value;
            MarkFields();
            _settings?.Refresh();
        }
    }
    
    /// <summary>
    /// True when the key of one field may be renamed or removed in the mode on screen.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <remarks>
    /// Arranging the form is design work, so every key edit lives there and the answer to which
    /// mode never depends on what the file has been through. A list row is data with row controls
    /// of its own, so its index is not a key. See [[AllowsKeyEdit]].
    /// </remarks>
    public bool CanEditKeyAt(string pointer)
    {
        if (!FieldViewModel.AllowsKeyEdit(_isDesignMode))
            return false;
        return FieldViewModel.IsObjectAt(_document, JsonPointer.Parent(pointer));
    }

    /// <summary>
    /// True when a key may be added to one object in the mode on screen.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the object in the data.</param>
    /// <remarks>The same rule as a rename, with the object the key lands in standing in for the key.</remarks>
    public bool CanAddKeyAt(string pointer)
    {
        if (!FieldViewModel.AllowsKeyEdit(_isDesignMode))
            return false;
        return FieldViewModel.IsObjectAt(_document, pointer);
    }

    /// <summary>True when a key may be added to the object this page shows.</summary>
    public bool CanAddKeyHere => CanAddKeyAt(_currentPointer);

    /// <summary>
    /// Adds one key holding a blank value to an object.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the object in the data.</param>
    /// <param name="templateName">The palette entry the new key holds.</param>
    /// <returns>True when the key was added.</returns>
    public bool AddKey(string pointer, string templateName)
    {
        if (!CanAddKeyAt(pointer))
            return false;

        // a carried schema is what the form reads, so a key in an object it shapes lands in it
        // as well. an object it does not shape is read from the data, so the key lands there alone.
        if (_document.IsShapeCarried && _editor.TryContainerSchemaPointer(pointer, out _))
            return _designer.Add(templateName, pointer, targetKey: null, DropEdge.Into);

        return _designer.AddKeyInData(pointer, templateName, targetKey: null, DropEdge.Into);
    }

    /// <summary>
    /// Declares the shape of one loose list from the rows it holds.
    /// </summary>
    /// <param name="listPointer">The JSON Pointer of the array in the data.</param>
    /// <param name="tagKey">The key that splits the rows into branches, or null for one shape.</param>
    /// <returns>True when the shape was written, false when the mode or the rows refused it.</returns>
    /// <remarks>
    /// Writes the schema alone, so no row data changes. A row missing a key the shape names
    /// draws it blank, and the first edit writes the key. From here on the file carries its
    /// shape, so a new row lands holding every key its shape names.
    /// </remarks>
    public bool DeclareListShape(string listPointer, string? tagKey)
    {
        if (JsonPointer.Resolve(_document.Root, listPointer) is not JsonArray rows || rows.Count == 0)
            return false;
        if (_document.FindSchema(listPointer)?.Items is not null)
            return false;   // the list already has a shape
        if (!_editor.TryListSchemaPointer(listPointer, out string schemaPointer))
            return false;

        JsonNode? items = Document.DescribeItems(rows, tagKey);
        if (items is null && tagKey is null)
            return Refuse("A template needs every row to be a group.");
        if (items is null)
            return Refuse($"Splitting needs a text value at {tagKey} in every row.");

        if (!TryWriteSchema(schemaPointer, "items", items))
            return false;

        Notice = string.Empty;
        return true;
    }

    /// <summary>The authoring settings for the picked field, or null when none is picked.</summary>
    public FieldSettingsViewModel? Settings
    {
        get => _settings;
        private set
        {
            if (ReferenceEquals(_settings, value))
                return;
            _settings = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(HasSettings));
        }
    }
    
    /// <summary>The schema tree, read only, for a panel that reads a keyword the parser drops.</summary>
    internal JsonNode SchemaRoot => _document.SchemaRoot;

    /// <summary>
    /// True when the mode allows a write of this schema keyword.
    /// </summary>
    /// <param name="keyword">The schema keyword.</param>
    /// <remarks>Edit mode keeps the shape of the file, so it writes cosmetic keywords only.</remarks>
    public bool CanWriteSchema(string keyword)
    {
        if (_isDesignMode)
            return true;
        return Document.IsCosmeticKeyword(keyword);
    }
    
    /// <summary>
    /// Adds or drops the required rule of a field.
    /// </summary>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="key">The key the field has in its parent object.</param>
    /// <param name="required">True to make the field required.</param>
    /// <returns>True when write happened, false when the mode refused it.</returns>
    /// <remarks>The rule sits on the parent object, so it cannot ride on TryWriteSchema.</remarks>
    public bool TrySetRequired(string schemaPointer, string key, bool required)
    {
        if (!CanWriteSchema("required"))
            return false;

        string propertiesPointer = JsonPointer.Parent(schemaPointer);
        if (JsonPointer.LastSegment(propertiesPointer) != "properties")
            return false;
        
        using (_document.BeginBatch())
            _editor.SetRequired(JsonPointer.Parent(propertiesPointer), key, required);
        return true;
    }

    /// <summary>
    /// Makes one field name every row of the list it sits in, or stops it.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <returns>True when the write happened, false when the field or the mode refused it.</returns>
    /// <remarks>
    /// The rule sits on the list node, which every schema holds whatever the rows look like, so
    /// rows free to differ keep it. Picking a new field overwrites the one keyword.
    /// </remarks>
    public bool ToggleRowName(string pointer)
    {
        string rowPointer = JsonPointer.Parent(pointer);
        string listPointer = JsonPointer.Parent(rowPointer);
        FieldSchema? list = _document.FindSchema(listPointer);
        if (list?.Kind != FieldKind.Array)
            return false;
        if (JsonPointer.Resolve(_document.Root, rowPointer) is not JsonObject)
            return false;

        // rows free to differ have no shared shape to ask, so the field is read where it is
        FieldSchema field = _document.FindSchema(pointer)
            ?? Document.Describe(JsonPointer.Resolve(_document.Root, pointer));
        if (field.Kind != FieldKind.String || field.IsSeparator || field.TagValue is not null)
            return false;

        if (!_editor.TryListSchemaPointer(listPointer, out string schemaPointer))
            return false;

        string key = JsonPointer.LastSegment(pointer);
        JsonNode? written = JsonValue.Create(key);

        // the field already names the rows, so the click turns it off
        if (list.RowLabelKey == key)
            written = null;

        return TryWriteSchema(schemaPointer, "x-row-label", written);
    }

    /// <summary>
    /// Groups the writes that follow into one undo step.
    /// </summary>
    /// <returns>A scope that closes the step when it is disposed.</returns>
    /// <remarks>A setting that writes two keywords needs one Ctrl+Z to take both back.</remarks>
    public BatchScope BeginBatch()
    {
        return _document.BeginBatch();
    }

    /// <summary>
    /// Writes one schema keyword of a field.
    /// </summary>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="keyword">The schema keyword to write.</param>
    /// <param name="value">The new value, or null to drop the keyword.</param>
    /// <param name="step">Whether the edit joins the previous undo step.</param>
    /// <returns>True when the write happened, false when the mode refused it.</returns>
    /// <remarks>The one door every schema write uses, so no caller can miss the mode rule.</remarks>
    public bool TryWriteSchema(string schemaPointer, string keyword, JsonNode? value, UndoStep step = UndoStep.New)
    {
        if (!CanWriteSchema(keyword))
            return false;

        string pointer = JsonPointer.Child(schemaPointer, keyword);
        bool present = JsonPointer.TryResolve(_document.SchemaRoot, pointer, out _);
        if (Array.IndexOf(CaptionKeywords, keyword) >= 0)
            _captionWrite = schemaPointer;

        try
        {
            // an absent keyword is already the default, so dropping it beats writing a value nobody needed
            if (value is null)
            {
                if (present)
                    _document.Remove(pointer, EditTarget.Schema);
                return true;
            }

            if (present)
                _document.Set(pointer, value, EditTarget.Schema, step);
            else
                _document.Insert(pointer, value, EditTarget.Schema);
            return true;
        }
        finally
        {
            _captionWrite = null;
        }
    }

    /// <summary>
    /// Adds a field at the slot a palette drag landed on.
    /// </summary>
    /// <param name="templateName">The palette entry to add.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the field was added.</returns>
    /// <remarks>
    /// The only way a field is added. One compound edit, so one undo takes back both the
    /// schema and the data.
    /// </remarks>
    public bool AddFieldAt(string templateName, string toPointer, DropEdge edge)
    {
        if (!_isDesignMode || edge == DropEdge.None)
            return false;

        string container = edge == DropEdge.Into ? toPointer : JsonPointer.Parent(toPointer);

        // the same rule the Add key control follows, so a drag from the palette and a click on
        // the control leave the same file. Writing the schema for a document that carries none
        // would turn a reading of it into a contract the next open holds every row to.
        if (_document.IsShapeCarried && _editor.TryContainerSchemaPointer(container, out _))
            return _designer.AddAt(templateName, toPointer, edge);

        string? targetKey = edge == DropEdge.Into ? null : JsonPointer.LastSegment(toPointer);
        return _designer.AddKeyInData(container, templateName, targetKey, edge);
    }

    /// <summary>
    /// Names why a new field cannot land on this slot, or null when it can.
    /// </summary>
    /// <param name="toPointer">The JSON Pointer of the field it would land beside, or the group it would land in.</param>
    /// <param name="edge">Which slot it would take.</param>
    /// <remarks>Reads the shape only, so a palette drag can name the reason before the drop.</remarks>
    public string? AddRefusal(string toPointer, DropEdge edge)
    {
        return _designer.AddRefusal(toPointer, edge);
    }

    /// <summary>
    /// Takes the picked field out of the schema and out of the file.
    /// </summary>
    /// <returns>True when the field was removed.</returns>
    public bool RemoveField()
    {
        if (_settings is null)
            return false;
        return RemoveFieldAt(_settings.Pointer);
    }

    /// <summary>
    /// Takes one field out of the file, and out of the schema when the schema names it.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <returns>True when the field was removed.</returns>
    public bool RemoveFieldAt(string pointer)
    {
        if (!CanEditKeyAt(pointer))
            return false;

        // a key a carried schema names must leave it too, or the form would draw a ghost.
        // an inferred schema names the keys the data holds, so dropping one is a data edit.
        if (WritesSchema(pointer, out string schemaPointer))
            _designer.Remove(pointer, schemaPointer, JsonPointer.LastSegment(pointer));
        else
            _designer.RemoveInData(pointer);

        if (_settings?.Pointer == pointer)
            Settings = null;
        return true;
    }

    /// <summary>
    /// Renames the key of the picked field.
    /// </summary>
    /// <param name="newKey">The key the field takes.</param>
    /// <returns>True when the key changed.</returns>
    /// <remarks>
    /// One compound edit on the schema and the data. A key already in use refuses the rename.
    /// </remarks>
    public bool RenameField(string newKey)
    {
        if (_settings is null || !CanEditKeyAt(_settings.Pointer))
            return false;

        string? renamed;
        if (WritesSchema(_settings.Pointer, out _))
            renamed = _designer.Rename(_settings.Pointer, _settings.SchemaPointer, _settings.Key, newKey);
        else
            renamed = _designer.RenameInData(_settings.Pointer, _settings.Key, newKey);

        if (renamed is null)
            return false;

        SelectField(renamed);
        return true;
    }

    /// <summary>
    /// Marks the group a drag in flight would drop into.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the group under the drag, empty to clear the mark.</param>
    /// <remarks>A drop beside a field is drawn by the view, which owns the geometry.</remarks>
    public void MarkDropTarget(string pointer)
    {
        foreach (FieldViewModel field in Fields)
        {
            MarkDropTarget(field, pointer);
        }
    }

    /// <summary>
    /// Marks the field a drag is carrying.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field under the drag, empty to clear the mark.</param>
    /// <remarks>A palette drag carries no field, so it marks nothing.</remarks>
    public void MarkDragged(string pointer)
    {
        foreach (FieldViewModel field in Fields)
        {
            MarkDragged(field, pointer);
        }
    }

    /// <summary>
    /// Puts a message in the status bar.
    /// </summary>
    /// <param name="message">Why the action was refused, empty to clear.</param>
    public void ShowNotice(string message)
    {
        Notice = message;
    }

    /// <summary>
    /// True when a drag can pick this field up.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field.</param>
    /// <remarks>
    /// The same gate as a rename, because a drag moves a key. A key the schema does not name
    /// drags as well, and moves in the data alone.
    /// </remarks>
    public bool CanDragField(string pointer)
    {
        return CanEditKeyAt(pointer);
    }

    /// <summary>
    /// Names why a drop would be refused, or null when it would go through.
    /// </summary>
    /// <param name="fromPointer">The JSON Pointer of the field being dragged.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it would take.</param>
    /// <remarks>Reads the shape only, so a drag can name the reason before the drop.</remarks>
    public string? DropRefusal(string fromPointer, string toPointer, DropEdge edge)
    {
        if (WritesSchema(fromPointer, out _))
            return _designer.DropRefusal(fromPointer, toPointer, edge);
        if (edge == DropEdge.None || fromPointer.Length == 0)
            return null;

        string fromContainer = JsonPointer.Parent(fromPointer);
        string toContainer = edge == DropEdge.Into ? toPointer : JsonPointer.Parent(toPointer);
        if (fromContainer == toContainer)
            return null;

        // the key leaves one object and joins another, so both have to allow the edit
        if (JsonPointer.Resolve(_document.Root, toContainer) is not JsonObject)
            return "A field can only land in a group.";
        if (!CanAddKeyAt(toContainer))
            return "The group you dropped on is part of a shape, so a field joins it in design mode.";
        if (JsonPointer.TryResolve(_document.Root, JsonPointer.Child(toContainer, JsonPointer.LastSegment(fromPointer)), out _))
            return "That key is already in the group you dropped on.";
        return null;
    }

    /// <summary>
    /// Moves a field to the slot beside another field, or into a group.
    /// </summary>
    /// <param name="fromPointer">The JSON Pointer of the field being dragged.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the field moved.</returns>
    /// <remarks>
    /// One compound edit on the schema and the data. A key already in the destination refuses
    /// the drop, and so does a drop that crosses a block list boundary.
    /// </remarks>
    public bool MoveFieldTo(string fromPointer, string toPointer, DropEdge edge)
    {
        if (!CanEditKeyAt(fromPointer))
            return false;

        if (WritesSchema(fromPointer, out _))
        {
            MoveResult result = _designer.Move(fromPointer, toPointer, edge);
            if (result.Refusal is not null)
                return Refuse(result.Refusal);
            if (!result.Moved)
                return false;

            Notice = string.Empty;
            if (result.Pointer.Length > 0)
                SelectField(result.Pointer);
            return true;
        }

        // a key the schema does not name moves in the data alone, because writing the schema
        // would turn a reading of the file into a contract outside readers hold
        if (edge == DropEdge.None || fromPointer.Length == 0 || fromPointer == toPointer)
            return false;

        string key = JsonPointer.LastSegment(fromPointer);
        string fromContainer = JsonPointer.Parent(fromPointer);
        string toContainer = edge == DropEdge.Into ? toPointer : JsonPointer.Parent(toPointer);

        // A group cannot land inside itself.
        if (toContainer == fromPointer || toContainer.StartsWith(fromPointer + "/", StringComparison.Ordinal))
            return false;
        if (DropRefusal(fromPointer, toPointer, edge) is { } refusal)
            return Refuse(refusal);

        if (fromContainer == toContainer)
        {
            if (edge == DropEdge.Into)
                return false;   // already in this group, so the drop has nowhere to put it
            if (!_editor.SlotKey(fromContainer, key, JsonPointer.LastSegment(toPointer), edge, EditTarget.Data))
                return false;

            Notice = string.Empty;
            return true;
        }

        // MoveKey joins the key at the end, so a drop beside a field then walks it to that slot
        using (_document.BeginBatch())
        {
            _editor.MoveKey(fromContainer, toContainer, key, EditTarget.Data);
            if (edge != DropEdge.Into)
                _editor.SlotKey(toContainer, key, JsonPointer.LastSegment(toPointer), edge, EditTarget.Data);
        }

        Notice = string.Empty;
        SelectField(JsonPointer.Child(toContainer, key));
        return true;
    }

    /// <summary>Moves the picked field one place up among its siblings.</summary>
    /// <returns>True when the field moved.</returns>
    public bool MoveFieldUp()
    {
        return _settings is not null && MoveFieldAt(_settings.Pointer, -1);
    }

    /// <summary>Moves the picked field one place down among its siblings.</summary>
    /// <returns>True when the field moved.</returns>
    public bool MoveFieldDown()
    {
        return _settings is not null && MoveFieldAt(_settings.Pointer, 1);
    }

    /// <summary>
    /// Moves one field a place up or down among its siblings.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="offset">How many places to shift, negative for up.</param>
    /// <returns>True when the field moved.</returns>
    /// <remarks>
    /// The same gate as a rename. A key the schema names moves there so every row follows. A key
    /// it does not name moves in the data alone.
    /// </remarks>
    public bool MoveFieldAt(string pointer, int offset)
    {
        if (!CanEditKeyAt(pointer))
            return false;

        if (WritesSchema(pointer, out string schemaPointer))
            return _designer.Nudge(pointer, schemaPointer, JsonPointer.LastSegment(pointer), offset);

        return _designer.NudgeInData(pointer, offset);
    }

    /// <summary>Takes back the newest edit.</summary>
    public void Undo()
    {
        _document.Undo();
    }
    
    /// <summary>Puts back the edit that was taken away.</summary>
    public void Redo()
    {
        _document.Redo();
    }
    
    /// <summary>
    /// Writes the document back to the file it came from.
    /// </summary>
    /// <returns>True when the file was written, false when a broken rule refused it.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the document has no file path.</exception>
    public bool Save()
    {
        if (!CanSave)
            return Refuse(SaveRefusal);

        _document.Save();
        RaiseSaveState();
        return true;
    }

    /// <summary>
    /// Writes the document to a new path and follows it.
    /// </summary>
    /// <param name="path">The file to create or overwrite.</param>
    /// <returns>True when the file was written, false when a broken rule refused it.</returns>
    public bool SaveAs(string path)
    {
        if (!CanSave)
            return Refuse(SaveRefusal);

        _document.SaveAs(path);
        RaiseSaveState();
        return true;
    }
    
    /// <summary>
    /// Shows the form for one row, or the whole document when the pointer is empty.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the row to open.</param>
    public void ZoomTo(string pointer)
    {
        if (_currentPointer == pointer)
            return;

        _currentPointer = pointer;
        RaisePropertyChanged(nameof(CurrentPointer));
        RaisePropertyChanged(nameof(IsZoomed));
        BuildFields();
    }
    
    /// <summary>
    /// Shows the page above this one. Does nothing at the root.
    /// </summary>
    public void GoUp()
    {
        if (Crumbs.Count == 0)
            return;

        // the crumbs are the pages above this one, so the last of them is the parent page
        ZoomTo(Crumbs[^1].Pointer);
    }

    /// <summary>
    /// Opens the page, folds and rows needed to put one field on screen.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field to show.</param>
    public void Reveal(string pointer)
    {
        ZoomTo("");

        // each pass zooms one row deeper, so the walk ends at the pointer at the latest
        while (!TryOpenPath(pointer, out string zoomTarget))
        {
            ZoomTo(zoomTarget);
        }
    }

    /// <summary>
    /// Opens the folds and rows that put one field on screen, without diving into a row.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field to show.</param>
    /// <remarks>Climbing to the page that holds the field is not a dive, so the walk still climbs.</remarks>
    public void RevealOnPage(string pointer)
    {
        while (IsZoomed && !OnThisPage(pointer))
        {
            GoUp();
        }

        TryOpenPath(pointer, out _);
    }

    /// <summary>
    /// Opens or closes one explorer row.
    /// </summary>
    /// <param name="node">The row to open or close.</param>
    public void ToggleNode(TreeNodeViewModel node)
    {
        _tree.Toggle(node);
    }

    /// <summary>
    /// Marks one explorer row, opens it when it has children, and puts its field on screen.
    /// </summary>
    /// <param name="node">The row the user picked.</param>
    /// <remarks>Picking a row never closes it. The caret is the only way to close one.</remarks>
    public void SelectNode(TreeNodeViewModel node)
    {
        SelectField(node.Pointer);
        _tree.Select(node);
        RevealOnPage(node.Pointer);
    }

    /// <summary>
    /// Marks one explorer row and opens its field on a page of its own.
    /// </summary>
    /// <param name="node">The row the user dived into.</param>
    /// <remarks>The row becomes the page. Reveal would settle for a fold, which is not what was asked.</remarks>
    public void DiveNode(TreeNodeViewModel node)
    {
        SelectField(node.Pointer);
        _tree.Select(node);
        ZoomTo(node.Pointer);
    }

    /// <summary>
    /// Shows the authoring settings for one field.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field. A pointer with no schema clears the panel.</param>
    public void SelectField(string pointer)
    {
        if (!_editor.TrySchemaPointer(pointer, out string schemaPointer))
        {
            Settings = null;
            return;
        }

        string[] steps = JsonPointer.Parse(pointer);
        Settings = new FieldSettingsViewModel(this, pointer, schemaPointer, steps[^1]);
    }

    /// <summary>
    /// Takes a field out of the form, or puts it back.
    /// </summary>
    /// <param name="node">The explorer row of the field.</param>
    public void ToggleHidden(TreeNodeViewModel node)
    {
        if (!node.CanHide)
            return;
        if (!_editor.TrySchemaPointer(node.Pointer, out string schemaPointer))
            return;

        // absent means shown, so showing a field drops the key rather than writing false
        if (node.IsHidden)
        {
            TryWriteSchema(schemaPointer, "x-hidden", null);
            return;
        }

        TryWriteSchema(schemaPointer, "x-hidden", JsonValue.Create(true));
    }

    /// <summary>
    /// Stops listening. Call this when the tab closes.
    /// </summary>
    public void Dispose()
    {
        _document.Changed -= OnDocumentChanged;
        
        // dispose all fields when disposable
        DisposeFields();
    }
    // ----------------HELPERS----------------
    private void DisposeFields()
    {
        foreach (FieldViewModel field in Fields)
        {
            if (field is IDisposable disposable)
                disposable.Dispose();
        }
    }
    
    private static void MarkDropTarget(FieldViewModel field, string pointer)
    {
        field.IsDropTarget = field.Pointer == pointer;
        foreach (FieldViewModel child in field.Children)
        {
            MarkDropTarget(child, pointer);
        }
    }

    private static void MarkDragged(FieldViewModel field, string pointer)
    {
        field.IsDragging = field.Pointer == pointer;
        foreach (FieldViewModel child in field.Children)
        {
            MarkDragged(child, pointer);
        }
    }

    private void MarkFields()
    {
        foreach (FieldViewModel field in Fields)
        {
            field.IsDesignMode = _isDesignMode;
            if (_isDesignMode)
                ExpandContainers(field);
        }
        IndexFields();   // the key control follows the mode, and no rebuild ran to refresh it
    }

    // Design mode is about the layout, so every container opens to show it. A shape edit
    // rebuilds the form, and a container left shut would hide the change that just landed.
    private static void ExpandContainers(FieldViewModel field)
    {
        if (field is GroupFieldViewModel group)
            group.IsExpanded = true;
        if (field is ListFieldViewModel list)
            list.IsExpanded = true;
        foreach (FieldViewModel child in field.Children)
        {
            ExpandContainers(child);
        }
    }

    /// <summary>True when an edit at this pointer writes the schema rather than the data alone.</summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="schemaPointer">Where the field sits in the schema, empty when it writes data.</param>
    /// <remarks>
    /// The one place this is decided. A schema read from the data resolves every pointer, so
    /// asking only whether the schema names the field answers yes for every document and turns
    /// a reading of the file into a contract the next open holds every row to.
    /// </remarks>
    private bool WritesSchema(string pointer, out string schemaPointer)
    {
        schemaPointer = "";
        return _document.IsShapeCarried && _editor.TrySchemaPointer(pointer, out schemaPointer);
    }

    // A refused drop says why, because a silent refusal reads as a broken drag.
    private bool Refuse(string message)
    {
        Notice = message;
        return false;
    }

    // Repaints every field the schema pointer names. A field inside a repeated row exists once
    // per row, and every one of them reads the same schema.
    private void RefreshCaptions(string fieldSchemaPointer)
    {
        foreach (FieldViewModel field in _fieldsByPointer.Values)
        {
            if (_editor.TrySchemaPointer(field.Pointer, out string pointer) && pointer == fieldSchemaPointer)
                field.RefreshCaption();
        }
    }

    private void BuildFields()
    {
        if (_building)
            return; // currently building, skip

        _building = true;
        try
        {
            DisposeFields();
            Fields.Clear();

            FieldSchema? shown = _document.FindSchema(_currentPointer);
            if (shown is not null)
            {
                foreach (FieldSchema child in shown.Children)
                {
                    if (child.Hidden || child.IsSeparator)
                        continue;

                    string pointer = JsonPointer.Child(_currentPointer, child.Key);
                    FieldViewModel? field = FieldFactory.Create(_document, child, pointer, _openFolds);
                    if (field is null)
                        continue; // no widget yet, skip. form still show what it can edit
                    field.RefreshError();
                    field.IsDesignMode = _isDesignMode;
                    if (_isDesignMode)
                        ExpandContainers(field);
                    Fields.Add(field);
                }
            }

            IndexFields();
            BuildCrumbs();
        }
        finally
        {
            _building = false;
        }
    }

    private void IndexFields()
    {
        _fieldsByPointer.Clear();
        foreach (FieldViewModel field in Fields)
        {
            Index(field); // recursive indexing 
        }
        RaisePropertyChanged(nameof(CanAddKeyHere));
    }
    
    private void Index(FieldViewModel field)
    {
        _fieldsByPointer[field.Pointer] = field;

        foreach (FieldViewModel child in field.Children)
        {
            Index(child); // recursive
        }
    }

    // A page holds a pointer or it does not. "/products/1" is not the page of "/products/10".
    private bool OnThisPage(string pointer)
    {
        if (_currentPointer.Length == 0)
            return true;
        if (!pointer.StartsWith(_currentPointer, StringComparison.Ordinal))
            return false;
        return pointer.Length == _currentPointer.Length || pointer[_currentPointer.Length] == '/';
    }

    private bool TryOpenPath(string pointer, out string zoomTarget)
    {
        zoomTarget = "";
        if (!OnThisPage(pointer))
            return true;

        List<string> steps = [];
        string walked = _currentPointer;
        foreach (string segment in JsonPointer.Parse(pointer[_currentPointer.Length..]))
        {
            walked = walked + "/" + JsonPointer.Escape(segment);
            steps.Add(walked);
        }

        for (int index = 0; index < steps.Count; index++)
        {
            if (!_fieldsByPointer.TryGetValue(steps[index], out FieldViewModel? field))
                return true; // no widget for this step, nothing left to open
            if (field is GroupFieldViewModel group)
            {
                group.IsExpanded = true;
                continue;
            }

            if (field is not ListFieldViewModel list)
                continue;

            list.IsExpanded = true;
            if (index + 1 >= steps.Count)
                continue;   // the list is the target, so no row opens

            // a row this deep has no fold to open in, so the walk has to dive
            if (list.IsTooDeep)
            {
                zoomTarget = steps[index + 1];
                return false;
            }

            list.SelectedItem = Row(list, steps[index + 1]);
        }

        return true;
    }
    
    private static FieldViewModel? Row(ListFieldViewModel list, string pointer)
    {
        foreach (FieldViewModel item in list.Children)
        {
            if (item.Pointer == pointer)
                return item;
        }
        return null;
    }

    private void OnDocumentChanged(DocumentChange change)
    {
        RaiseHistoryChanged();

        // a field is seeding its own missing keys, so the build in progress already covers it
        if (_building)
            return;
        
        // A caption carries no rule and no shape, so nothing below needs to run for one.
        // Rebuilding the form on every keystroke stalls the typing and drops every fold state.
        if (_captionWrite is not null)
        {
            RefreshCaptions(_captionWrite);
            _settings?.Refresh();
            return;
        }

        RefreshProblems();
        _tree.Refresh(change);

        if (change.Target == EditTarget.Schema)
        {
            _settings?.Refresh();
            BuildFields();
            return;
        }

        if (ReanchorIfGone())
            return; // the move already rebuilt the form

        // an inferred schema names the keys an object holds and draws them in the order it holds
        // them, so gaining, losing or reordering one reshapes the form. The change lands on the
        // container, and a container only refreshes its values.
        if (!_document.IsShapeCarried
            && change.Kind is ChangeKind.Insert or ChangeKind.Remove or ChangeKind.Move
            && JsonPointer.Resolve(_document.Root, change.Pointer) is JsonObject)
        {
            _settings?.Refresh();

            // the group rebuilds its own fields, so every fold outside it is left alone
            if (_fieldsByPointer.TryGetValue(change.Pointer, out FieldViewModel? container)
                && container is GroupFieldViewModel group)
            {
                group.RefreshShape();
                IndexFields();
                return;
            }

            BuildFields();   // the page holds the object, and the page has no field of its own
            return;
        }

        if (!_fieldsByPointer.TryGetValue(change.Pointer, out FieldViewModel? field))
        {
            BuildFields();
            return;
        }

        _building = true;
        try
        {
            field.RefreshValue();
            field.RefreshError();
        }
        finally
        {
            _building = false;
        }

        // a container just rebuilt its children, so the map points at fields that are gone
        if (field is GroupFieldViewModel or ListFieldViewModel)
            IndexFields();

        // a row is named by what it holds, so an edit inside it renames the bar above
        if (_fieldsByPointer.TryGetValue(JsonPointer.Parent(change.Pointer), out FieldViewModel? row))
            row.RefreshRowName();

        // a crumb is named by a value inside its row, so an edit up the path renames it
        if (IsZoomed)
            BuildCrumbs();
    }
    
    private void BuildCrumbs()
    {
        Crumbs.Clear();
        if (_currentPointer.Length == 0)
        {
            LeafLabel = FileName;
            return;
        }

        List<(string Label, string Pointer)> trail = [(FileName, "")];
        FieldSchema? schema = _document.Schema;
        string walked = "";

        foreach (string segment in JsonPointer.Parse(_currentPointer))
        {
            bool isRow = schema?.Kind == FieldKind.Array;
            walked = walked + "/" + JsonPointer.Escape(segment);
            schema = _document.FindSchema(walked);
            if (!isRow)
                continue;

            int.TryParse(segment, NumberStyles.None, CultureInfo.InvariantCulture, out int index);
            trail.Add((_labels.Row(walked, index), walked));
        }

        // the deepest step is this page, so it leaves the trail and becomes the heading
        LeafLabel = trail[^1].Label;
        trail.RemoveAt(trail.Count - 1);

        for (int index = 0; index < trail.Count; index++)
        {
            Crumbs.Add(new CrumbViewModel(trail[index].Label, trail[index].Pointer, index < trail.Count - 1));
        }
    }
    
    // Falls back to the nearest row that is still there. Returns true when the form moved.
    private bool ReanchorIfGone()
    {
        if (_currentPointer.Length == 0)
            return false;
        if (JsonPointer.TryResolve(_document.Root, _currentPointer, out _))
            return false;

        string pointer = _currentPointer;
        while (pointer.Length > 0 && !JsonPointer.TryResolve(_document.Root, pointer, out _))
        {
            pointer = JsonPointer.Parent(JsonPointer.Parent(pointer));   // drop the index, then the list key
        }

        ZoomTo(pointer);
        return true;
    }
    
    // A rule can break anywhere, not only where the edit landed, so the whole document is checked.
    private void RefreshProblems()
    {
        HashSet<string> broken = [];
        Problems.Clear();
        foreach (ValidationError error in _document.Validate())
        {
            broken.Add(error.Pointer);
            List<string> labels = _labels.Trail(error.Pointer);
            if (labels.Count == 0)
            {
                Problems.Add(new ProblemViewModel(error.Pointer, FileName, "", error.Message));
                continue;
            }

            string field = labels[^1];
            labels.RemoveAt(labels.Count - 1);
            labels.Insert(0, FileName);
            Problems.Add(new ProblemViewModel(error.Pointer, field, string.Join(" > ", labels), error.Message));
        }
        _tree.Problems = broken;
        RaisePropertyChanged(nameof(CanSave));
        RaisePropertyChanged(nameof(NeedsSaveConfirm));
        if (CanSave && Notice == SaveRefusal)
            Notice = string.Empty;
    }

    // Every edit can flip the save state and both history flags.
    private void RaiseHistoryChanged()
    {
        RaisePropertyChanged(nameof(IsDirty));
        RaisePropertyChanged(nameof(CanUndo));
        RaisePropertyChanged(nameof(CanRedo));
    }
    
    // Saving raises no Changed, and SaveAs renames the heading at the root.
    private void RaiseSaveState()
    {
        RaisePropertyChanged(nameof(IsDirty));
        RaisePropertyChanged(nameof(FilePath));
        RaisePropertyChanged(nameof(FileName));
        BuildCrumbs();
    }

}