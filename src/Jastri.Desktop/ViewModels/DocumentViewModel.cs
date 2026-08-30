using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Globalization;
using System.IO;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>The shape one palette button writes.</summary>
/// <param name="SchemaJson">The schema node for the new field.</param>
/// <param name="DataJson">The data value for the new field, or null when the field holds none.</param>
internal readonly record struct FieldTemplate(string SchemaJson, string? DataJson);

public sealed class DocumentViewModel: ViewModelBase, IDisposable
{
    private readonly Document _document;
    private readonly Dictionary<string, FieldViewModel> _fieldsByPointer = [];
    private bool _building;
    private string _currentPointer = string.Empty;
    private string _leafLabel = string.Empty;
    
    private readonly Dictionary<string, TreeNodeViewModel> _nodesByPointer = [];
    private readonly HashSet<string> _openNodes = [];
    private readonly HashSet<string> _problemPointers = [];
    private string _selectedNode = string.Empty;
    private bool _isDesignMode;
    private string _notice = string.Empty;
    private FieldSettingsViewModel? _settings;

    // The field schema a caption write is landing on, or null. An insert and a remove report
    // the container, so the change alone cannot tell a caption from a shape edit.
    private string? _captionWrite;

    // Schema keywords that carry no rule, so writing one cannot change what the file must hold.
    private static readonly string[] CosmeticKeywords = ["title", "description"];

    // Named once, because the drag shows it before the drop and MoveFieldTo shows it after.
    private const string RowBoundaryMessage =
        "A field cannot cross a block list boundary. Every row shares one template.";

    // The palette. A key names the button and is also the key stem a new field takes.
    // Schema text, not a CLR object, so nothing here needs reflection.
    private static readonly Dictionary<string, FieldTemplate> Templates = new(StringComparer.Ordinal)
    {
        ["text"] = new("""{ "type": "string" }""", """ "" """),
        ["longText"] = new("""{ "type": "string", "x-widget": "text" }""", """ "" """),
        ["number"] = new("""{ "type": "number" }""", "0"),
        ["toggle"] = new("""{ "type": "boolean" }""", "false"),
        ["options"] = new("""{ "type": "string", "enum": [ "One", "Two" ] }""", """ "One" """),
        ["date"] = new("""{ "type": "string", "format": "date-time" }""", """ "" """),
        ["colour"] = new("""{ "type": "string", "x-widget": "colour" }""", """ "#4d9fff" """),
        ["image"] = new("""{ "type": "string", "x-widget": "image" }""", """ "" """),
        ["file"] = new("""{ "type": "string", "x-widget": "file" }""", """ "" """),
        ["group"] = new("""{ "type": "object", "properties": { } }""", "{ }"),
        ["list"] = new("""{ "type": "array", "items": { "type": "string" } }""", "[ ]"),
        ["blockList"] = new("""{ "type": "array", "items": { "type": "object", "properties": { } } }""", "[ ]"),
    };
    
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
    
    /// <summary>
    /// The explorer rows, in file order, with the children of every open row listed under it.
    /// </summary>
    public ObservableCollection<TreeNodeViewModel> Nodes { get; } = [];
    
    /// <summary>
    /// Builds the form for a document and starts listening for changes.
    /// </summary>
    /// <param name="document">The document to edit.</param>
    public DocumentViewModel(Document document)
    {
        _document = document;
        BuildFields();
        RefreshProblems();
        BuildNodes();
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
            MarkEyes();
            MarkFields();
            _settings?.Refresh();
        }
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
        return Array.IndexOf(CosmeticKeywords, keyword) >= 0;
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
        if (Array.IndexOf(CosmeticKeywords, keyword) >= 0)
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
    /// Adds a field to the object the form is showing.
    /// </summary>
    /// <param name="templateName">The palette entry to add.</param>
    /// <returns>True when the field was added.</returns>
    /// <remarks>One compound edit, so one undo takes back both the schema and the data.</remarks>
    public bool AddField(string templateName)
    {
        return AddInto(templateName, AddContainer(), null, DropEdge.None);
    }

    /// <summary>
    /// Adds a field at the slot a palette drag landed on.
    /// </summary>
    /// <param name="templateName">The palette entry to add.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the field was added.</returns>
    public bool AddFieldAt(string templateName, string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.None)
            return false;
        if (edge == DropEdge.Into)
            return AddInto(templateName, IntoContainer(toPointer), null, edge);
        return AddInto(templateName, ParentPointer(toPointer), LastSegment(toPointer), edge);
    }

    /// <summary>
    /// Names why a new field cannot land on this slot, or null when it can.
    /// </summary>
    /// <param name="toPointer">The JSON Pointer of the field it would land beside, or the group it would land in.</param>
    /// <param name="edge">Which slot it would take.</param>
    /// <remarks>Reads the shape only, so a palette drag can name the reason before the drop.</remarks>
    public string? AddRefusal(string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.None)
            return null;
        string container = edge == DropEdge.Into ? IntoContainer(toPointer) : ParentPointer(toPointer);
        if (!TryContainerSchemaPointer(container, out _))
            return "A new field needs an object to land in.";
        return null;
    }

    // The one write both the palette click and the palette drag go through. A target key slots
    // the new field beside that key, and no target key leaves it last.
    private bool AddInto(string templateName, string container, string? targetKey, DropEdge edge)
    {
        if (!_isDesignMode)
            return false;
        if (!Templates.TryGetValue(templateName, out FieldTemplate template))
            return false;
        if (!TryContainerSchemaPointer(container, out string containerSchemaPointer))
            return false;

        string key = FreeKey(container, templateName);
        string propertiesPointer = containerSchemaPointer + "/properties";
        List<string> rows = Containers(container);

        using BatchScope batch = _document.BeginBatch();
        // a block list with no rows gets one, so the new field has a row to show in
        if (rows.Count == 0)
        {
            string listPointer = ParentPointer(container);
            if (JsonPointer.TryResolve(_document.Root, listPointer, out JsonNode? listNode) && listNode is JsonArray { Count: 0 })
            {
                _document.Insert(JsonPointer.Child(listPointer, "-"), new JsonObject());
                rows = Containers(container);
            }
        }
        
        if (!JsonPointer.TryResolve(_document.SchemaRoot, propertiesPointer, out _))
            _document.Insert(propertiesPointer, new JsonObject(), EditTarget.Schema);
        _document.Insert(JsonPointer.Child(propertiesPointer, key), JsonNode.Parse(template.SchemaJson), EditTarget.Schema);

        if (template.DataJson is not null)
        {
            foreach (string row in rows)
            {
                _document.Insert(JsonPointer.Child(row, key), JsonNode.Parse(template.DataJson));
            }
        }

        if (targetKey is null)
            return true;

        SlotKey(propertiesPointer, key, targetKey, edge, EditTarget.Schema);
        foreach (string row in rows)
        {
            SlotKey(row, key, targetKey, edge, EditTarget.Data);
        }
        return true;
    }

    /// <summary>
    /// Takes the picked field out of the schema and out of the file.
    /// </summary>
    /// <returns>True when the field was removed.</returns>
    public bool RemoveField()
    {
        if (!_isDesignMode || _settings is null)
            return false;

        string key = _settings.Key;
        string containerPointer = ParentPointer(_settings.Pointer);

        using BatchScope batch = _document.BeginBatch();
        _document.Remove(_settings.SchemaPointer, EditTarget.Schema);
        foreach (string container in Containers(containerPointer))
        {
            string dataPointer = JsonPointer.Child(container, key);
            if (JsonPointer.TryResolve(_document.Root, dataPointer, out _))
                _document.Remove(dataPointer);
        }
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
        if (!_isDesignMode || _settings is null)
            return false;
        if (newKey.Length == 0 || newKey == _settings.Key)
            return false;

        string propertiesPointer = ParentPointer(_settings.SchemaPointer);
        if (!JsonPointer.TryResolve(_document.SchemaRoot, propertiesPointer, out JsonNode? node))
            return false;
        if (node is not JsonObject properties || properties.ContainsKey(newKey))
            return false;

        string oldKey = _settings.Key;
        string containerPointer = ParentPointer(_settings.Pointer);
        List<string> containers = Containers(containerPointer);
        foreach (string container in containers)
        {
            if (JsonPointer.TryResolve(_document.Root, JsonPointer.Child(container, newKey), out _))
                return false;
        }

        using (_document.BeginBatch())
        {
            RenameKey(propertiesPointer, oldKey, newKey, EditTarget.Schema);
            RenameRequired(ParentPointer(propertiesPointer), oldKey, newKey);
            foreach (string container in containers)
            {
                RenameKey(container, oldKey, newKey, EditTarget.Data);
            }
        }

        SelectField(JsonPointer.Child(containerPointer, newKey));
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
    /// <remarks>A list row is data, so it moves with the row controls rather than with a drag.</remarks>
    public bool CanDragField(string pointer)
    {
        return TrySchemaPointer(pointer, out _);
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
        if (edge == DropEdge.None || fromPointer.Length == 0)
            return null;

        string fromContainer = ParentPointer(fromPointer);
        string toContainer = edge == DropEdge.Into ? toPointer : ParentPointer(toPointer);
        if (fromContainer == toContainer)
            return null;
        if (!string.Equals(RowPrefix(fromContainer), RowPrefix(toContainer), StringComparison.Ordinal))
            return RowBoundaryMessage;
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
        if (!_isDesignMode || edge == DropEdge.None)
            return false;
        if (fromPointer.Length == 0 || fromPointer == toPointer)
            return false;

        string key = LastSegment(fromPointer);
        string fromContainer = ParentPointer(fromPointer);
        string toContainer = edge == DropEdge.Into ? toPointer : ParentPointer(toPointer);

        // A group cannot land inside itself.
        if (toContainer.StartsWith(fromPointer + "/", StringComparison.Ordinal) || toContainer == fromPointer)
            return false;
        if (!TrySchemaPointer(fromPointer, out string fromSchemaPointer))
            return false;
        if (!TryContainerSchemaPointer(toContainer, out string toContainerSchemaPointer))
            return false;

        string fromProperties = ParentPointer(fromSchemaPointer);
        string toProperties = toContainerSchemaPointer + "/properties";

        if (fromContainer == toContainer)
            return ReorderField(fromProperties, fromContainer, key, LastSegment(toPointer), edge);

        // The rows must line up, or the drop is a migration rather than a move.
        if (!string.Equals(RowPrefix(fromContainer), RowPrefix(toContainer), StringComparison.Ordinal))
            return Refuse(RowBoundaryMessage);

        List<string> fromContainers = Containers(fromContainer);
        List<string> toContainers = Containers(toContainer);
        if (fromContainers.Count != toContainers.Count)
            return false;
        if (!IsKeyFree(toProperties, toContainers, key))
            return Refuse("That key is already in the group you dropped on.");

        using (_document.BeginBatch())
        {
            MoveKey(fromProperties, toProperties, key, EditTarget.Schema);
            MoveRequired(ParentPointer(fromProperties), toContainerSchemaPointer, key);
            for (int index = 0; index < fromContainers.Count; index++)
            {
                MoveKey(fromContainers[index], toContainers[index], key, EditTarget.Data);
            }

            if (edge != DropEdge.Into)
            {
                string targetKey = LastSegment(toPointer);
                SlotKey(toProperties, key, targetKey, edge, EditTarget.Schema);
                foreach (string container in toContainers)
                {
                    SlotKey(container, key, targetKey, edge, EditTarget.Data);
                }
            }
        }

        Notice = string.Empty;
        SelectField(JsonPointer.Child(toContainer, key));
        return true;
    }

    /// <summary>Moves the picked field one place up among its siblings.</summary>
    /// <returns>True when the field moved.</returns>
    public bool MoveFieldUp()
    {
        return MoveField(-1);
    }

    /// <summary>Moves the picked field one place down among its siblings.</summary>
    /// <returns>True when the field moved.</returns>
    public bool MoveFieldDown()
    {
        return MoveField(1);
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
    /// <exception cref="InvalidOperationException">Thrown when the document has no file path.</exception>
    public void Save()
    {
        _document.Save();
        RaiseSaveState();
    }
    
    /// <summary>
    /// Writes the document to a new path and follows it.
    /// </summary>
    /// <param name="path">The file to create or overwrite.</param>
    public void SaveAs(string path)
    {
        _document.SaveAs(path);
        RaiseSaveState();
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
    /// Opens or closes one explorer row.
    /// </summary>
    /// <param name="node">The row to open or close.</param>
    public void ToggleNode(TreeNodeViewModel node)
    {
        if (!node.HasChildren)
            return;

        if (!_openNodes.Remove(node.Pointer))
            _openNodes.Add(node.Pointer);

        BuildNodes();
    }

    /// <summary>
    /// Marks one explorer row, opens it when it has children, and puts its field on screen.
    /// </summary>
    /// <param name="node">The row the user picked.</param>
    /// <remarks>Picking a row never closes it. The caret is the only way to close one.</remarks>
    public void SelectNode(TreeNodeViewModel node)
    {
        _selectedNode = node.Pointer;
        SelectField(node.Pointer);

        if (node.HasChildren && _openNodes.Add(node.Pointer))
        {
            BuildNodes();   // the rows are rebuilt, so this also marks the new selection
            Reveal(node.Pointer);
            return;
        }

        foreach (TreeNodeViewModel row in Nodes)
        {
            row.IsSelected = row.Pointer == _selectedNode;
        }

        Reveal(node.Pointer);
    }
    
    /// <summary>
    /// Shows the authoring settings for one field.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field. A pointer with no schema clears the panel.</param>
    public void SelectField(string pointer)
    {
        if (!TrySchemaPointer(pointer, out string schemaPointer))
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
        if (!TrySchemaPointer(node.Pointer, out string schemaPointer))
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

    private void MarkFields()
    {
        foreach (FieldViewModel field in Fields)
        {
            field.IsDesignMode = _isDesignMode;
            if (_isDesignMode)
                ExpandContainers(field);
        }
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

    private void MarkEyes()
    {
        foreach (TreeNodeViewModel node in Nodes)
        {
            node.ShowEye = _isDesignMode && node.CanHide;
        }
    }
    
    // Names the schema node behind a data pointer. An object step is a property, an array
    // step is the one item schema every row shares.
    private bool TrySchemaPointer(string dataPointer, out string schemaPointer)
    {
        return TrySchemaPointer(dataPointer, out schemaPointer, out bool endsOnKey) && endsOnKey;
    }

    // endsOnKey is false when the pointer ends on an array row rather than an object key.
    private bool TrySchemaPointer(string dataPointer, out string schemaPointer, out bool endsOnKey)
    {
        schemaPointer = "";
        FieldSchema? schema = _document.Schema;
        string walked = "";
        endsOnKey = false;

        foreach (string segment in JsonPointer.Parse(dataPointer))
        {
            if (schema is null)
                return false;

            if (schema.Kind == FieldKind.Object)
            {
                schemaPointer = JsonPointer.Child(schemaPointer + "/properties", segment);
                endsOnKey = true;
            }
            else if (schema.Kind == FieldKind.Array)
            {
                schemaPointer = schemaPointer + "/items";
                endsOnKey = false;
            }
            else
            {
                return false;
            }

            walked = JsonPointer.Child(walked, segment);
            schema = _document.FindSchema(walked);
        }

        return schema is not null;
    }
    
    // Field order is key order in properties, so a reorder is a Move on the schema keys.
    // The data keys follow, so the saved file reads in the order the form shows.
    private bool MoveField(int offset)
    {
        if (!_isDesignMode || _settings is null)
            return false;

        string propertiesPointer = ParentPointer(_settings.SchemaPointer);
        if (!JsonPointer.TryResolve(_document.SchemaRoot, propertiesPointer, out JsonNode? node))
            return false;
        if (node is not JsonObject properties)
            return false;

        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in properties)
        {
            keys.Add(property.Key);
        }

        int from = keys.IndexOf(_settings.Key);
        int to = from + offset;
        if (from < 0 || to < 0 || to >= keys.Count)
            return false;

        using BatchScope batch = _document.BeginBatch();
        _document.Move(
            JsonPointer.Child(propertiesPointer, keys[from]),
            JsonPointer.Child(propertiesPointer, keys[to]),
            EditTarget.Schema);

        foreach (string container in Containers(ParentPointer(_settings.Pointer)))
        {
            string dataFrom = JsonPointer.Child(container, keys[from]);
            string dataTo = JsonPointer.Child(container, keys[to]);
            if (JsonPointer.TryResolve(_document.Root, dataFrom, out _)
                && JsonPointer.TryResolve(_document.Root, dataTo, out _))
            {
                _document.Move(dataFrom, dataTo);
            }
        }
        return true;
    }

    // A refused drop says why, because a silent refusal reads as a broken drag.
    private bool Refuse(string message)
    {
        Notice = message;
        return false;
    }

    // A key already in the destination refuses the drop, in the schema or in any row of the data.
    private bool IsKeyFree(string toProperties, List<string> toContainers, string key)
    {
        if (JsonPointer.TryResolve(_document.SchemaRoot, JsonPointer.Child(toProperties, key), out _))
            return false;
        foreach (string container in toContainers)
        {
            if (JsonPointer.TryResolve(_document.Root, JsonPointer.Child(container, key), out _))
                return false;
        }
        return true;
    }

    private bool ReorderField(string properties, string container, string key, string targetKey, DropEdge edge)
    {
        if (edge == DropEdge.Into)
            return false;

        using (_document.BeginBatch())
        {
            if (!SlotKey(properties, key, targetKey, edge, EditTarget.Schema))
                return false;
            foreach (string row in Containers(container))
            {
                SlotKey(row, key, targetKey, edge, EditTarget.Data);
            }
        }
        Notice = string.Empty;
        return true;
    }

    // Move takes the key out then puts it back at the slot index, so the slot key differs by direction.
    private bool SlotKey(string containerPointer, string key, string targetKey, DropEdge edge, EditTarget target)
    {
        JsonNode root = target == EditTarget.Schema ? _document.SchemaRoot : _document.Root;
        if (!JsonPointer.TryResolve(root, containerPointer, out JsonNode? node))
            return false;
        if (node is not JsonObject container)
            return false;

        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in container)
        {
            keys.Add(property.Key);
        }

        int fromIndex = keys.IndexOf(key);
        int targetIndex = keys.IndexOf(targetKey);
        if (fromIndex < 0 || targetIndex < 0)
            return false;

        int slot;
        if (edge == DropEdge.Above)
            slot = fromIndex > targetIndex ? targetIndex : targetIndex - 1;
        else
            slot = fromIndex < targetIndex ? targetIndex : targetIndex + 1;

        if (slot < 0 || slot >= keys.Count || keys[slot] == key)
            return false;

        _document.Move(
            JsonPointer.Child(containerPointer, key),
            JsonPointer.Child(containerPointer, keys[slot]),
            target);
        return true;
    }

    // Across containers there is no Move, so the key leaves one object and joins the end of the other.
    private void MoveKey(string fromContainerPointer, string toContainerPointer, string key, EditTarget target)
    {
        JsonNode root = target == EditTarget.Schema ? _document.SchemaRoot : _document.Root;
        if (!JsonPointer.TryResolve(root, JsonPointer.Child(fromContainerPointer, key), out JsonNode? value))
            return;

        JsonNode? moved = value?.DeepClone();
        _document.Remove(JsonPointer.Child(fromContainerPointer, key), target);
        _document.Insert(JsonPointer.Child(toContainerPointer, key), moved, target);
    }

    // A field that leaves an object takes its required rule with it, or the rule would name a key nobody has.
    private void MoveRequired(string fromObjectPointer, string toObjectPointer, string key)
    {
        string fromRequired = fromObjectPointer + "/required";
        if (!JsonPointer.TryResolve(_document.SchemaRoot, fromRequired, out JsonNode? node))
            return;
        if (node is not JsonArray required)
            return;

        int found = -1;
        for (int index = 0; index < required.Count; index++)
        {
            if (required[index] is JsonValue name && name.TryGetValue(out string? text) && text == key)
            {
                found = index;
                break;
            }
        }
        if (found < 0)
            return;

        _document.Remove(
            JsonPointer.Child(fromRequired, found.ToString(CultureInfo.InvariantCulture)),
            EditTarget.Schema);

        string toRequired = toObjectPointer + "/required";
        if (!JsonPointer.TryResolve(_document.SchemaRoot, toRequired, out _))
            _document.Insert(toRequired, new JsonArray(), EditTarget.Schema);
        _document.Insert(toRequired + "/-", JsonValue.Create(key), EditTarget.Schema);
    }

    // The row a container sits in, empty when no list is above it. A drop that changes it
    // crosses a block list boundary, which is a migration rather than a move.
    private string RowPrefix(string containerPointer)
    {
        string prefix = "";
        string walked = "";
        foreach (string segment in JsonPointer.Parse(containerPointer))
        {
            if (JsonPointer.TryResolve(_document.Root, walked, out JsonNode? node) && node is JsonArray)
                prefix = JsonPointer.Child(walked, segment);
            walked = JsonPointer.Child(walked, segment);
        }
        return prefix;
    }

    // The last step of a pointer, which for a field is its key.
    // Repaints every field the schema pointer names. A field inside a repeated row exists once
    // per row, and every one of them reads the same schema.
    private void RefreshCaptions(string fieldSchemaPointer)
    {
        foreach (FieldViewModel field in _fieldsByPointer.Values)
        {
            if (TrySchemaPointer(field.Pointer, out string pointer) && pointer == fieldSchemaPointer)
                field.RefreshCaption();
        }
    }

    private static string LastSegment(string pointer)
    {
        string[] steps = JsonPointer.Parse(pointer);
        if (steps.Length == 0)
            return "";
        return steps[^1];
    }

    // There is no rename mutator, so a rename is remove, insert, then move back into the old slot.
    private void RenameKey(string containerPointer, string oldKey, string newKey, EditTarget target)
    {
        JsonNode root = target == EditTarget.Schema ? _document.SchemaRoot : _document.Root;
        if (!JsonPointer.TryResolve(root, containerPointer, out JsonNode? node))
            return;
        if (node is not JsonObject container || !container.ContainsKey(oldKey))
            return;

        string? neighbour = KeyAfter(container, oldKey);
        JsonNode? value = container[oldKey]?.DeepClone();

        _document.Remove(JsonPointer.Child(containerPointer, oldKey), target);
        _document.Insert(JsonPointer.Child(containerPointer, newKey), value, target);
        if (neighbour is null)
            return;

        _document.Move(
            JsonPointer.Child(containerPointer, newKey),
            JsonPointer.Child(containerPointer, neighbour),
            target);
    }

    // The required list names keys, so a rename must follow it or the rule points at nothing.
    private void RenameRequired(string objectSchemaPointer, string oldKey, string newKey)
    {
        string requiredPointer = objectSchemaPointer + "/required";
        if (!JsonPointer.TryResolve(_document.SchemaRoot, requiredPointer, out JsonNode? node))
            return;
        if (node is not JsonArray required)
            return;

        for (int index = 0; index < required.Count; index++)
        {
            if (required[index] is not JsonValue name || !name.TryGetValue(out string? text) || text != oldKey)
                continue;

            string slot = JsonPointer.Child(requiredPointer, index.ToString(CultureInfo.InvariantCulture));
            _document.Set(slot, JsonValue.Create(newKey), EditTarget.Schema);
            return;
        }
    }

    // The key that holds the slot after this one, or null when this key is last.
    private static string? KeyAfter(JsonObject container, string key)
    {
        bool found = false;
        foreach (KeyValuePair<string, JsonNode?> property in container)
        {
            if (found)
                return property.Key;
            if (property.Key == key)
                found = true;
        }
        return null;
    }

    // The schema node of one object in the data. A block list row resolves to its item template.
    private bool TryContainerSchemaPointer(string dataPointer, out string schemaPointer)
    {
        schemaPointer = "";
        FieldSchema? container = _document.FindSchema(dataPointer);
        if (container is null || container.Kind != FieldKind.Object)
            return false;
        if (dataPointer.Length == 0)
            return true;
        return TrySchemaPointer(dataPointer, out schemaPointer, out _);
    }

    // A field inside a repeated row exists once per row, so a shape edit must touch every row.
    private List<string> Containers(string containerPointer)
    {
        List<string> pointers = [""];
        foreach (string segment in JsonPointer.Parse(containerPointer))
        {
            List<string> next = [];
            foreach (string pointer in pointers)
            {
                if (!JsonPointer.TryResolve(_document.Root, pointer, out JsonNode? node))
                    continue;
                if (node is JsonArray rows)
                {
                    for (int index = 0; index < rows.Count; index++)
                    {
                        next.Add(JsonPointer.Child(pointer, index.ToString(CultureInfo.InvariantCulture)));
                    }
                    continue;
                }
                next.Add(JsonPointer.Child(pointer, segment));
            }
            pointers = next;
        }
        return pointers;
    }

    // A new field needs a key nobody uses, so the palette never collides with a key already there.
    // Where the palette writes. Beside the picked field, inside it when it holds other fields,
    // and into the row template when it is a block list. Nothing picked means the open page.
    private string AddContainer()
    {
        if (_settings is null)
            return _currentPointer;
        if (!_fieldsByPointer.TryGetValue(_settings.Pointer, out FieldViewModel? field))
            return ParentPointer(_settings.Pointer);
        if (field is GroupFieldViewModel)
            return field.Pointer;
        // every row shares one template, so a field added to a block list lands in the template
        if (field is ListFieldViewModel { IsObjectList: true })
            return JsonPointer.Child(field.Pointer, "0");
        return ParentPointer(field.Pointer);
    }

    private string FreeKey(string container, string stem)
    {
        string key = stem;
        int suffix = 2;
        while (IsKeyTaken(container, key))
        {
            key = stem + suffix.ToString(CultureInfo.InvariantCulture);
            suffix++;
        }
        return key;
    }

    private bool IsKeyTaken(string container, string key)
    {
        string pointer = JsonPointer.Child(container, key);
        if (_document.FindSchema(pointer) is not null)
            return true;
        return JsonPointer.TryResolve(_document.Root, pointer, out _);
    }

    // The pointer of the container a field sits in. Empty for a field at the root.
    private static string ParentPointer(string pointer)
    {
        int lastSlash = pointer.LastIndexOf('/');
        if (lastSlash <= 0)
            return "";
        return pointer[..lastSlash];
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
                    FieldViewModel? field = FieldFactory.Create(_document, child, pointer);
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
    }
    
    private void Index(FieldViewModel field)
    {
        _fieldsByPointer[field.Pointer] = field;
        foreach (FieldViewModel child in field.Children)
        {
            Index(child); // recursive
        }
    }

    private bool TryOpenPath(string pointer, out string zoomTarget)
    {
        zoomTarget = "";
        if (!pointer.StartsWith(_currentPointer, StringComparison.Ordinal))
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

            if (list.IsZoomed)
            {
                zoomTarget = steps[index + 1];
                return false;
            }

            if (list.IsObjectList)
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
        RefreshTree(change);

        if (change.Target == EditTarget.Schema)
        {
            _settings?.Refresh();
            BuildFields();
            return;
        }

        if (ReanchorIfGone())
            return; // the move already rebuilt the form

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
            trail.Add((RowLabel(walked, index), walked));
        }

        // the deepest step is this page, so it leaves the trail and becomes the heading
        LeafLabel = trail[^1].Label;
        trail.RemoveAt(trail.Count - 1);

        for (int index = 0; index < trail.Count; index++)
        {
            Crumbs.Add(new CrumbViewModel(trail[index].Label, trail[index].Pointer, index < trail.Count - 1));
        }
    }
    
    // A row is named by its first text value, the same rule the list bars use.
    private string RowLabel(string pointer, int index)
    {
        FieldSchema? schema = _document.FindSchema(pointer);
        if (schema is not null && JsonPointer.Resolve(_document.Root, pointer) is JsonObject row)
        {
            foreach (FieldSchema child in schema.Children)
            {
                if (child.Kind != FieldKind.String)
                    continue;
                if (row[child.Key] is JsonValue value && value.TryGetValue(out string? text) && text.Length > 0)
                    return text;
                break;   // only the first text field names a row
            }
        }
        return "#" + index.ToString(CultureInfo.InvariantCulture);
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
            pointer = Parent(Parent(pointer));   // drop the index, then the list key
        }

        ZoomTo(pointer);
        return true;
    }
    
    // A rule can break anywhere, not only where the edit landed, so the whole document is checked.
    private void RefreshProblems()
    {
        Problems.Clear();
        _problemPointers.Clear();
        foreach (ValidationError error in _document.Validate())
        {
            _problemPointers.Add(error.Pointer);
            List<string> labels = LabelTrail(error.Pointer);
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
    }

    // Names every step of a pointer: schema labels for keys, row names for list indexes.
    private List<string> LabelTrail(string pointer)
    {
        List<string> labels = [];
        FieldSchema? schema = _document.Schema;
        string walked = "";

        foreach (string segment in JsonPointer.Parse(pointer))
        {
            bool isRow = schema?.Kind == FieldKind.Array;
            walked = walked + "/" + JsonPointer.Escape(segment);
            schema = _document.FindSchema(walked);

            if (isRow)
            {
                int.TryParse(segment, NumberStyles.None, CultureInfo.InvariantCulture, out int index);
                labels.Add(RowLabel(walked, index));
                continue;
            }

            if (schema is not null && schema.Label.Length > 0)
                labels.Add(schema.Label);
            else
                labels.Add(segment);
        }
        return labels;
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

    private static string Parent(string pointer)
    {
        int cut = pointer.LastIndexOf('/');
        if (cut < 0)
            return "";
        return pointer[..cut];
    }
    
    // every row shares one template, so a drop into a block list lands in the row template
    private string IntoContainer(string toPointer)
    {
        FieldSchema? schema = _document.FindSchema(toPointer);
        if (schema?.Kind == FieldKind.Array && schema.Items?.Kind == FieldKind.Object)
            return JsonPointer.Child(toPointer, "0");
        return toPointer;
    }

    // ----------------NODE----------------
    // A scalar edit only changes one preview, so the rows stay put and the scroll with them.
    // Anything else can change the shape of the tree.
    private void RefreshTree(DocumentChange change)
    {
        if (change.Target == EditTarget.Data
            && _nodesByPointer.TryGetValue(change.Pointer, out TreeNodeViewModel? node))
        {
            bool shapeChanged = node.Refresh();
            if (!shapeChanged && !node.HasChildren)
            {
                MarkErrors();
                return;
            }
        }

        BuildNodes();
    }

    private void BuildNodes()
    {
        Nodes.Clear();
        _nodesByPointer.Clear();
        AddNodes(_document.Root, "", 0);
        MarkErrors();
        MarkEyes();
    }
    
    private void AddNodes(JsonNode? parent, string pointer, int depth)
    {
        if (parent is JsonObject group)
        {
            foreach (KeyValuePair<string, JsonNode?> pair in group)
            {
                AddNode(pair.Key, JsonPointer.Child(pointer, pair.Key), pair.Value, depth, canHide: true);
            }
            return;
        }

        if (parent is not JsonArray list)
            return;

        for (int index = 0; index < list.Count; index++)
        {
            string key = index.ToString(CultureInfo.InvariantCulture);
            AddNode(key, JsonPointer.Child(pointer, key), list[index], depth, canHide: false);
        }
    }

    private void AddNode(string key, string pointer, JsonNode? value, int depth, bool canHide)
    {
        var node = new TreeNodeViewModel(_document, pointer, key, depth, canHide)
        {
            IsExpanded = _openNodes.Contains(pointer),
            IsSelected = pointer == _selectedNode,
        };

        Nodes.Add(node);
        _nodesByPointer[pointer] = node;

        if (node.HasChildren && node.IsExpanded)
            AddNodes(value, pointer, depth + 1);
    }

    private void MarkErrors()
    {
        foreach (TreeNodeViewModel node in Nodes)
        {
            node.HasError = _problemPointers.Contains(node.Pointer);
        }
    }
}