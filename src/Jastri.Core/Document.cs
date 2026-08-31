using System.Text.Json;
using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// What happened, and where, after every mutation.
/// </summary>
public readonly record struct DocumentChange(string Pointer, ChangeKind Kind, EditTarget Target);

/// <summary>
/// Specifies whether JSON output is formatted with indentation or written compactly.
/// </summary>
public enum JsonFormat
{
    /// <summary>
    /// Formats JSON output with indentation and line breaks for improved readability.
    /// </summary>
    Indented,

    /// <summary>
    /// Formats JSON output without indentation or line breaks to minimize its size.
    /// </summary>
    Compact
}

/// <summary>
/// Represents an active compound-edit scope that completes its associated batch when disposed.
/// </summary>
public readonly struct BatchScope : IDisposable
{
    private readonly Document? _document;

    internal BatchScope(Document document)
    {
        _document = document;
    }

    /// <summary>
    /// Completes the associated batch, committing its accumulated edits as a single undoable operation.
    /// </summary>
    public void Dispose()
    {
        _document?.EndBatch();
    }
}

/// <summary>
/// Represents a mutable JSON document with change notifications and undo/redo support.
/// </summary>
public sealed class Document
{
    private static readonly JsonSerializerOptions IndentedOptions = new() { WriteIndented = true };
    private static readonly JsonSerializerOptions CompactOptions = new() { WriteIndented = false };
    
    private readonly JsonNode _root;
    private readonly UndoLog _undoLog = new();
    private string? _filePath;
    private UndoBatch? _savedBatch;

    private bool _schemaEdited;
    private bool _shapeEdited;

    // Schema keywords that name or label a field. Writing one cannot change what the file must hold.
    private static readonly string[] CosmeticKeywords = ["title", "description", "x-row-label"];

    private readonly List<UndoRecord> _batchRecords = [];
    private readonly List<DocumentChange> _batchChanges = [];
    private int _batchDepth;

    private JsonNode? _schemaRoot;
    private FieldSchema? _schema;
    private bool _schemaDeclared;

    /// <summary>
    /// Gets the path of the file associated with this document, or <c>null</c> if the document has not been opened from or saved to a file.
    /// </summary>
    public string? FilePath => _filePath;

    /// <summary>
    /// Gets a value indicating whether the document contains changes that have not been saved.
    /// </summary>
    public bool IsDirty => !ReferenceEquals(_undoLog.NewestApplied, _savedBatch);

    /// <summary>
    /// Gets a value indicating whether the schema is carried by the file rather than read from the data.
    /// </summary>
    /// <remarks>
    /// True for a schema supplied on load, and from the first shape edit onwards, because the file
    /// takes that schema on the next save. A carried schema is a contract outside readers hold, so
    /// a key edit must write it. A schema read from the data follows the data on its own.
    /// </remarks>
    public bool IsSchemaCarried => _schemaDeclared || _schemaEdited;

    /// <summary>
    /// Gets a value indicating whether the file declares the shape of its values rather than the
    /// shape being read from the data.
    /// </summary>
    /// <remarks>
    /// A cosmetic keyword written onto a schema read from the data saves that schema, but declares
    /// nothing. The keys and their order are still only what the data happens to hold today, so a
    /// form drawn from one shape would stand for rows that are free to differ.
    /// </remarks>
    public bool IsShapeCarried => _schemaDeclared || _shapeEdited;

    /// <summary>
    /// Reports whether a schema keyword carries no rule.
    /// </summary>
    /// <param name="keyword">The schema keyword.</param>
    /// <returns>True when writing the keyword cannot change what the file must hold.</returns>
    public static bool IsCosmeticKeyword(string keyword)
    {
        return Array.IndexOf(CosmeticKeywords, keyword) >= 0;
    }

    private Document(JsonNode root)
    {
        _root = root;
    }

    /// <summary>
    /// Occurs when the document is modified, undone, or redone.
    /// </summary>
    public event Action<DocumentChange>? Changed;

    /// <summary>
    /// Gets the root node of the JSON document.
    /// </summary>
    public JsonNode Root => _root;
    
    /// <summary>
    /// Gets the root node of the schema, inferring one when the document has none.
    /// </summary>
    /// <remarks>Read only. Write through the four mutators with the schema target.</remarks>
    public JsonNode SchemaRoot
    {
        get
        {
            _schemaRoot ??= SchemaInference.Infer(_root);
            return _schemaRoot;
        }
    }

    /// <summary>
    /// Gets a value indicating whether an undo operation is available.
    /// </summary>
    public bool CanUndo => _undoLog.CanUndo;

    /// <summary>
    /// Gets a value indicating whether a previously undone change can be redone.
    /// </summary>
    public bool CanRedo => _undoLog.CanRedo;

    /// <summary>
    /// Gets the schema that describes the structure, fields, and constraints of the document's JSON content.
    /// If no schema was provided, a schema is inferred from the document content.
    /// </summary>
    public FieldSchema Schema
    {
        get
        {
            if (_schema is null)
            {
                _schemaRoot ??= SchemaInference.Infer(_root);
                _schema = SchemaParser.Parse(_schemaRoot);
            }
            return _schema;
        }
    }

    /// <summary>
    /// Validates the document against its schema.
    /// </summary>
    /// <returns>A read-only list of validation errors found in the document.</returns>
    public IReadOnlyList<ValidationError> Validate()
    {
        return Validator.Validate(_root, Schema, "");
    }

    /// <summary>
    /// Validates the field identified by the specified JSON Pointer against its schema.
    /// </summary>
    /// <param name="pointer">The JSON Pointer identifying the field to validate.</param>
    /// <returns>A read-only list of validation errors for the specified field, or an empty list when the field is valid, optional and missing, or not defined by the schema.</returns>
    public IReadOnlyList<ValidationError> Validate(string pointer)
    {
        FieldSchema? fieldSchema = Validator.FindSchema(Schema, _root, pointer);
        if (fieldSchema is null)
            return [];
        if (!JsonPointer.TryResolve(_root, pointer, out JsonNode? data))
        {
            if (fieldSchema.Required)
                return [new ValidationError(pointer, "This field is required")];
            return [];
        }
        if (fieldSchema.Required && Validator.IsBlank(data))
            return [new ValidationError(pointer, "This field is required")];

        return Validator.Validate(data, fieldSchema, pointer);
    }
    
    /// <summary>
    /// Returns the schema at a data pointer, or null when the pointer names nothing in the schema.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the value. An empty pointer returns the root schema.</param>
    public FieldSchema? FindSchema(string pointer)
    {
        return Validator.FindSchema(Schema, _root, pointer);
    }

    /// <summary>
    /// Reads a shape from one value.
    /// </summary>
    /// <param name="value">The value to read a shape from.</param>
    /// <returns>The shape the value describes.</returns>
    /// <remarks>A list that says nothing about its items reads each row here instead.</remarks>
    public static FieldSchema Describe(JsonNode? value)
    {
        return SchemaParser.Parse(SchemaInference.Infer(value));
    }

    /// <summary>
    /// Reads the item shape one list can declare from its rows.
    /// </summary>
    /// <param name="rows">The rows of the list.</param>
    /// <param name="tagKey">The key that splits the rows into branches, or null for one shape.</param>
    /// <returns>The items schema node to write, or null when the rows cannot take one.</returns>
    /// <remarks>
    /// One shape holds every key any row holds. A branch holds the keys of its own rows, with
    /// the tag key pinned to the value that picks it. Writing the node is the caller's edit.
    /// </remarks>
    public static JsonNode? DescribeItems(JsonArray rows, string? tagKey = null)
    {
        return SchemaInference.InferDeclaredItems(rows, tagKey);
    }

    // ----------------IN-MEMORY-READ/WRITE----------------

    /// <summary>
    /// Parses JSON text into a document.
    /// </summary>
    /// <param name="json">The JSON text to parse. The root value cannot be JSON <c>null</c>.</param>
    /// <param name="schemaJson">Schema that describe the JSON.</param>
    /// <returns>A document containing the parsed JSON root.</returns>
    /// <exception cref="ArgumentNullException"><paramref name="json"/> is <c>null</c>.</exception>
    /// <exception cref="JsonException">The supplied text is not valid JSON.</exception>
    /// <exception cref="ArgumentException">The parsed JSON root is <c>null</c>.</exception>
    public static Document Parse(string json, string? schemaJson = null)
    {
        JsonNode? root = JsonNode.Parse(json);
        if (root is null)
            throw new ArgumentException("The document root cannot be JSON null.", nameof(json));
        var document = new Document(root);
        if (schemaJson is not null)
        {
            document._schemaRoot = JsonNode.Parse(schemaJson);
            document._schemaDeclared = true;
        }
        return document;
    }

    /// <summary>
    /// Replaces the JSON value at the specified pointer with a copy of the supplied value and records the change for undo and redo.
    /// </summary>
    /// <param name="pointer">The JSON Pointer identifying an existing non-root value to replace.</param>
    /// <param name="value">The replacement value, or <c>null</c> to store a JSON null value.</param>
    /// <param name="target">The tree to write to. Data by default.</param>
    /// <param name="step">Whether the edit starts a new undo step or joins the newest one.</param>
    /// <exception cref="ArgumentException">
    /// <paramref name="pointer"/> does not identify an existing value or identifies the document root.
    /// </exception>
    /// <remarks>
    /// Same is ignored unless the newest step is a single Set of the same pointer and target.
    /// </remarks>
    public void Set(string pointer, JsonNode? value, EditTarget target = EditTarget.Data, UndoStep step = UndoStep.New)
    {
        JsonNode root = TargetRoot(target);
        if (!JsonPointer.TryResolve(root, pointer, out JsonNode? oldValue))
            throw new ArgumentException($"No value at pointer: {pointer}", nameof(pointer));
        if (ReferenceEquals(oldValue, root))
            throw new ArgumentException("Cannot set the root.", nameof(pointer));

        var record = new UndoRecord
        {
            Shape = UndoShape.SetValue,
            Pointer = pointer,
            Target = target,
            Old = oldValue?.DeepClone(),
            New = value?.DeepClone()
        };
        JsonPointer.Write(root, pointer, value?.DeepClone());
        PushRecord(record, step, pointer);
        Notify(new DocumentChange(pointer, ChangeKind.Set, target));
    }
    

    // ----------------FILE OPERATIONS----------------

    /// <summary>
    /// Opens a JSON document from the specified file path.
    /// </summary>
    /// <param name="path">The path of the file containing the JSON document.</param>
    /// <returns>A document initialized with the file's JSON content and associated with <paramref name="path"/>.</returns>
    /// <exception cref="ArgumentNullException"><paramref name="path"/> is <c>null</c>.</exception>
    /// <exception cref="FileNotFoundException">The file specified by <paramref name="path"/> does not exist.</exception>
    /// <exception cref="IOException">An error occurs while reading the file.</exception>
    /// <exception cref="UnauthorizedAccessException">The caller does not have permission to read the file.</exception>
    /// <exception cref="JsonException">The file content is not valid JSON.</exception>
    /// <exception cref="ArgumentException">The file contains JSON <c>null</c> as its root value.</exception>
    public static Document Open(string path)
    {
        Document document = Parse(File.ReadAllText(path));
        string schemaPath = Path.ChangeExtension(path, ".schema.json");
        if (File.Exists(schemaPath))
        {
            document._schemaRoot = JsonNode.Parse(File.ReadAllText(schemaPath));
            document._schemaDeclared = true;
        }
        document._filePath = path;
        return document;
    }

    /// <summary>
    /// Saves the document to its associated file path and marks the current state as saved.
    /// </summary>
    /// <param name="format">JSON output format.</param>
    /// <exception cref="InvalidOperationException">
    /// The document does not have an associated file path.
    /// </exception>
    public void Save(JsonFormat format = JsonFormat.Indented)
    {
        if (_filePath is null)
            throw new InvalidOperationException("The document has no file path. Use SaveAs");
        SaveAs(_filePath, format);
    }

    /// <summary>
    /// Saves the document as indented JSON at the specified path and associates the document with that file.
    /// </summary>
    /// <param name="path">The path of the file to create or overwrite.</param>
    /// <param name="format">JSON output format.</param>
    public void SaveAs(string path, JsonFormat format = JsonFormat.Indented)
    {
        JsonSerializerOptions options = format == JsonFormat.Compact ? CompactOptions : IndentedOptions;
        WriteFileAtomic(path, _root.ToJsonString(options));
        if (_schemaEdited && _schemaRoot is not null)
        {
            WriteFileAtomic(Path.ChangeExtension(path, ".schema.json"), _schemaRoot.ToJsonString(options));
            _schemaEdited = false;
        }

        _filePath = path;
        _savedBatch = _undoLog.NewestApplied;
    }

    // ----------------JSON OPERATIONS----------------

    /// <summary>
    /// Inserts a value at the specified JSON Pointer location.
    /// </summary>
    /// <param name="pointer">The JSON Pointer identifying a new object member or an array insertion position.</param>
    /// <param name="value">The JSON value to insert. A <c>null</c> value inserts a JSON null value.</param>
    /// <param name="target">The tree to write to. Data by default.</param>
    /// <exception cref="ArgumentException">
    /// <paramref name="pointer"/> does not identify a valid insertion location, identifies an existing object member,
    /// specifies an invalid array index, or has a parent that is not a JSON object or array.
    /// </exception>
    public void Insert(string pointer, JsonNode? value, EditTarget target = EditTarget.Data)
    {
        (JsonNode parent, string parentPointer, string lastSegment) = ResolveParentContainer(pointer, target);
        JsonNode before = parent.DeepClone();
        switch (parent)
        {
            case JsonObject jsonObject:
                if (jsonObject.ContainsKey(lastSegment))
                    throw new ArgumentException($"A value already exists at pointer: {pointer}", nameof(pointer));
                jsonObject[lastSegment] = value?.DeepClone();
                break;
            case JsonArray jsonArray:
                int itemIndex = jsonArray.Count;
                if (lastSegment != "-" && (!JsonPointer.TryParseIndex(lastSegment, out itemIndex) || itemIndex > jsonArray.Count))
                    throw new ArgumentException($"Cannot insert at pointer: {pointer}", nameof(pointer));
                jsonArray.Insert(itemIndex, value?.DeepClone());
                break;
            default:
                throw new ArgumentException($"Parent is not a container: {pointer}", nameof(pointer));
        }
        PushContainerRecord(parentPointer, pointer, before, parent, target);
        Notify(new DocumentChange(parentPointer, ChangeKind.Insert, target));
    }

    /// <summary>
    /// Removes the value identified by the specified JSON Pointer.
    /// </summary>
    /// <param name="pointer">The JSON Pointer identifying the object property or array element to remove.</param>
    /// <param name="target">The tree to write to. Data by default.</param>
    /// <exception cref="ArgumentException">
    /// <paramref name="pointer"/> does not identify an existing object property or array element, or its parent is not a container.
    /// </exception>
    public void Remove(string pointer, EditTarget target = EditTarget.Data)
    {
        (JsonNode parent, string parentPointer, string lastSegment) = ResolveParentContainer(pointer, target);
        JsonNode before = parent.DeepClone();
        switch (parent)
        {
            case JsonObject jsonObject:
            {
                if (!jsonObject.Remove(lastSegment))
                    throw new ArgumentException($"No value at pointer: {pointer}", nameof(pointer));
                break;
            }
            case JsonArray jsonArray:
            {
                if (!JsonPointer.TryParseIndex(lastSegment, out int itemIndex) || itemIndex >= jsonArray.Count)
                    throw new ArgumentException($"No element at pointer: {pointer}", nameof(pointer));
                jsonArray.RemoveAt(itemIndex);
                break;
            }
            default:
                throw new ArgumentException($"Parent is not a container: {pointer}", nameof(pointer));
        }
        PushContainerRecord(parentPointer, pointer, before, parent, target);
        Notify(new DocumentChange(parentPointer, ChangeKind.Remove, target));
    }

    /// <summary>
    /// Moves an element inside one array, or a key inside one object.
    /// </summary>
    /// <param name="fromPointer">The JSON Pointer identifying the array element or object member to move.</param>
    /// <param name="toPointer">The JSON Pointer identifying the destination slot, or an append segment.</param>
    /// <param name="target">The tree to write to. Data by default.</param>
    /// <exception cref="ArgumentException">
    /// The pointers do not resolve into the same container, the source does not exist,
    /// or the destination slot is invalid.
    /// </exception>
    /// <remarks>
    /// The destination names the slot to take. In an array that is an index, in an object it is the key
    /// that holds the slot now. The segment "-" means the last slot.
    /// </remarks>
    public void Move(string fromPointer, string toPointer, EditTarget target = EditTarget.Data)
    {
        (JsonNode fromParent, string fromParentPointer, string fromSegment) = ResolveParentContainer(fromPointer, target);
        (JsonNode toParent, _, string toSegment) = ResolveParentContainer(toPointer, target);
        if (!ReferenceEquals(fromParent, toParent))
            throw new ArgumentException("Move works inside one container. Use Remove and Insert across containers.", nameof(toPointer));

        JsonNode? before = fromParent switch
        {
            JsonArray jsonArray => MoveInArray(jsonArray, fromSegment, toSegment, fromPointer, toPointer),
            JsonObject jsonObject => MoveInObject(jsonObject, fromSegment, toSegment, fromPointer, toPointer),
            _ => throw new ArgumentException($"Parent is not a container: {fromPointer}", nameof(fromPointer)),
        };
        if (before is null)
            return;

        PushContainerRecord(fromParentPointer, fromPointer, before, fromParent, target);
        Notify(new DocumentChange(fromParentPointer, ChangeKind.Move, target));
    }


    // ----------------COMPOUND EDIT----------------
    /// <summary>
    /// Starts a compound edit so that every mutation until the scope is disposed undoes and redoes as one step.
    /// </summary>
    /// <returns>A scope that closes the compound edit when disposed.</returns>
    /// <remarks>
    /// Changed does not fire during the batch. The collected events fire in order when the batch closes,
    /// so a listener never sees a half finished edit. A nested batch joins the outermost one.
    /// </remarks>
    public BatchScope BeginBatch()
    {
        _batchDepth++;
        return new BatchScope(this);
    }

    internal void EndBatch()
    {
        if (_batchDepth == 0)
            return;
        _batchDepth--;
        if (_batchDepth > 0)
            return;

        if (_batchRecords.Count > 0)
        {
            _undoLog.Push(new UndoBatch { Records = _batchRecords.ToArray() });
            _batchRecords.Clear();
        }
        foreach (DocumentChange change in _batchChanges)
        {
            Changed?.Invoke(change);
        }
        _batchChanges.Clear();
    }
    
    // ----------------UNDO / REDO----------------
    
    /// <summary>
    /// Reverts the most recent change, restoring the previous value at the affected JSON Pointer.
    /// </summary>
    /// <remarks>
    /// If there are no changes available to undo, this method does nothing. When a change is reverted,
    /// the <see cref="Changed"/> event is raised with <see cref="ChangeKind.Undo"/>.
    /// </remarks>
    public void Undo()
    {
        if (_batchDepth > 0)
            throw new InvalidOperationException("Cannot undo inside a batch.");
        if (!_undoLog.TryPopUndo(out UndoBatch? batch))
            return;

        for (int index = batch.Records.Count - 1; index >= 0; index--)
        {
            Apply(batch.Records[index], batch.Records[index].Old);
        }
        for (int index = batch.Records.Count - 1; index >= 0; index--)
        {
            UndoRecord record = batch.Records[index];
            Changed?.Invoke(new DocumentChange(batch.Records[index].Pointer, ChangeKind.Undo, record.Target));
        }
    }

    /// <summary>
    /// Reapplies the most recently undone change, if one is available, and raises the <see cref="Changed"/> event with <see cref="ChangeKind.Redo"/>.
    /// </summary>
    /// <remarks>
    /// If there are no changes available to redo, this method does nothing. When a change is reapplied,
    /// the <see cref="Changed"/> event is raised with <see cref="ChangeKind.Redo"/>.
    /// </remarks>
    public void Redo()
    {
        if (_batchDepth > 0)
            throw new InvalidOperationException("Cannot redo inside a batch.");
        if (!_undoLog.TryPopRedo(out UndoBatch? batch))
            return;

        for (int index = 0; index < batch.Records.Count; index++)
        {
            Apply(batch.Records[index], batch.Records[index].New);
        }
        for (int index = 0; index < batch.Records.Count; index++)
        {
            UndoRecord record = batch.Records[index];
            Changed?.Invoke(new DocumentChange(batch.Records[index].Pointer, ChangeKind.Redo, record.Target));
        }
    }

    // ----------------HELPERS----------------
    
    /// <summary>
    /// Reorders one element inside an array and returns the pre-move clone, or null when nothing moved.
    /// </summary>
    private static JsonNode? MoveInArray(JsonArray jsonArray, string fromSegment, string toSegment, string fromPointer, string toPointer)
    {
        if (!JsonPointer.TryParseIndex(fromSegment, out int fromIndex) || fromIndex >= jsonArray.Count)
            throw new ArgumentException($"No element at pointer: {fromPointer}", nameof(fromPointer));
        int toIndex = jsonArray.Count - 1;
        if (toSegment != "-" && (!JsonPointer.TryParseIndex(toSegment, out toIndex) || toIndex >= jsonArray.Count))
            throw new ArgumentException($"No position at pointer: {toPointer}", nameof(toPointer));
        if (fromIndex == toIndex)
            return null;

        JsonNode before = jsonArray.DeepClone();
        JsonNode? moved = jsonArray[fromIndex];
        jsonArray.RemoveAt(fromIndex);   // RemoveAt detaches the node, so it can be re-inserted
        jsonArray.Insert(toIndex, moved);
        return before;
    }

    /// <summary>
    /// Reorders one property inside an object and returns the pre-move clone, or null when nothing moved.
    /// </summary>
    private static JsonNode? MoveInObject(JsonObject jsonObject, string fromSegment, string toSegment, string fromPointer, string toPointer)
    {
        var pairs = new List<KeyValuePair<string, JsonNode?>>(jsonObject.Count);
        int fromIndex = -1;
        int toIndex = -1;
        foreach (KeyValuePair<string, JsonNode?> property in jsonObject)
        {
            if (property.Key == fromSegment)
                fromIndex = pairs.Count;
            if (property.Key == toSegment)
                toIndex = pairs.Count;
            pairs.Add(property);
        }
        if (fromIndex < 0)
            throw new ArgumentException($"No value at pointer: {fromPointer}", nameof(fromPointer));
        if (toSegment == "-")
            toIndex = pairs.Count - 1;
        else if (toIndex < 0)
            throw new ArgumentException($"No position at pointer: {toPointer}", nameof(toPointer));
        if (fromIndex == toIndex)
            return null;

        JsonNode before = jsonObject.DeepClone();
        KeyValuePair<string, JsonNode?> moved = pairs[fromIndex];
        pairs.RemoveAt(fromIndex);
        pairs.Insert(toIndex, moved);

        jsonObject.Clear();   // Clear detaches every value, so the same nodes go back in
        for (int index = 0; index < pairs.Count; index++)
        {
            jsonObject.Add(pairs[index].Key, pairs[index].Value);
        }
        return before;
    }

    private JsonNode TargetRoot(EditTarget target)
    {
        if (target == EditTarget.Data)
            return _root;
        _schemaRoot ??= SchemaInference.Infer(_root);
        return _schemaRoot;
    }
    
    // An insert and a remove undo by putting the container back, so the record names the container
    // rather than what was written. writePointer is what the caller asked for.
    private void PushRecord(UndoRecord record, UndoStep step, string writePointer)
    {
        if (record.Target == EditTarget.Schema)
        {
            _schema = null;  // the parsed tree is stale, rebuild it on next read
            _schemaEdited = true; // the sidecar must be written on next save
            if (!IsCosmeticWrite(writePointer))
                _shapeEdited = true;
        }
        else
        {
            DropInferredSchema(record.Shape);
        }
        
        if (_batchDepth > 0)
        {
            _batchRecords.Add(record);  // the batch is already one step
            return;
        }
        if (step == UndoStep.Same && TryMergeWithNewest(record)) 
            return;
        
        _undoLog.Push(new UndoBatch{ Records = [record]});
    }
    
    /// <summary>
    /// Folds a repeat edit of one value into the newest step. Returns false when the step cannot take it.
    /// </summary>
    private bool TryMergeWithNewest(UndoRecord record)
    {
        if (_undoLog.CanRedo)
            return false;  // a fresh edit must clear the redo stack, so it needs its own push

        UndoBatch? newest = _undoLog.NewestApplied;
        if (newest is null || newest.Records.Count != 1)
            return false;
        if (ReferenceEquals(newest, _savedBatch))
            return false; // that step marks the saved state, so IsDirty must still flip

        UndoRecord open = newest.Records[0];
        if (open.Shape != UndoShape.SetValue)
            return false;
        if (open.Pointer != record.Pointer || open.Target != record.Target)
            return false;

        open.New = record.New;
        return true;
    }
    
    private void Notify(DocumentChange change)
    {
        if (_batchDepth > 0)
        {
            _batchChanges.Add(change);
            return;
        }
        Changed?.Invoke(change);
    }

    private void Apply(UndoRecord record, JsonNode? value)
    {
        if (record.Target == EditTarget.Schema)
            _schema = null;
        else
            DropInferredSchema(record.Shape);
        JsonNode root = TargetRoot(record.Target);
        switch (record.Shape)
        {
            case UndoShape.SetValue:
                JsonPointer.Write(root, record.Pointer, value?.DeepClone());
                break;
            case UndoShape.ReplaceContainer:
                RestoreContainer(root, record.Pointer, value!);
                break;
            default:
                throw new InvalidOperationException($"Unknown undo shape: {record.Shape}");
        }
    }
    
    // True when a schema write lands on a keyword that carries no rule. A key may be named "title"
    // too, so the parent segment tells a keyword under a schema node from a key under "properties".
    private static bool IsCosmeticWrite(string pointer)
    {
        if (!IsCosmeticKeyword(JsonPointer.LastSegment(pointer)))
            return false;
        return JsonPointer.LastSegment(JsonPointer.Parent(pointer)) != "properties";
    }

    // An inferred schema names the keys the data holds, so adding or dropping one rewrites it.
    // A plain value write cannot, and re-reading the whole document on every keystroke is waste.
    private void DropInferredSchema(UndoShape shape)
    {
        if (_schemaDeclared || _shapeEdited || shape == UndoShape.SetValue)
            return;

        List<KeyValuePair<string, JsonNode>> kept = [];
        if (_schemaEdited && _schemaRoot is not null)
            CollectCosmetic(_schemaRoot, "", kept);

        _schema = null;
        if (kept.Count == 0)
        {
            _schemaRoot = null;   // read again on next use
            return;
        }

        // a cosmetic keyword rides on a schema read from the data, and the fresh read never held
        // it. A keyword whose field is gone is dropped with it.
        _schemaRoot = SchemaInference.Infer(_root);
        foreach (KeyValuePair<string, JsonNode> write in kept)
        {
            if (JsonPointer.Resolve(_schemaRoot, JsonPointer.Parent(write.Key)) is not JsonObject owner)
                continue;
            owner[JsonPointer.LastSegment(write.Key)] = write.Value.DeepClone();
        }
    }

    // Every cosmetic keyword in a schema, by pointer.
    private static void CollectCosmetic(JsonNode node, string pointer, List<KeyValuePair<string, JsonNode>> found)
    {
        if (node is not JsonObject jsonObject)
            return;

        foreach (KeyValuePair<string, JsonNode?> entry in jsonObject)
        {
            if (entry.Value is null)
                continue;

            string child = JsonPointer.Child(pointer, entry.Key);
            if (IsCosmeticWrite(child))
            {
                found.Add(new KeyValuePair<string, JsonNode>(child, entry.Value));
                continue;
            }
            CollectCosmetic(entry.Value, child, found);
        }
    }

    /// <summary>Refills the container at the pointer from a snapshot. Never swaps the node, so the root works too.</summary>
    private static void RestoreContainer(JsonNode root, string pointer, JsonNode snapshot)
    {
        JsonNode? target = JsonPointer.Resolve(root, pointer);
        switch (target)
        {
            case JsonObject jsonObject:
                jsonObject.Clear();
                foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)snapshot)
                    jsonObject[property.Key] = property.Value?.DeepClone();
                break;
            case JsonArray jsonArray:
                jsonArray.Clear();
                foreach (JsonNode? element in (JsonArray)snapshot)
                    jsonArray.Add(element?.DeepClone());
                break;
            default:
                throw new InvalidOperationException($"No container at pointer: {pointer}");
        }
    }

    
    private (JsonNode Parent, string ParentPointer, string LastSegment) ResolveParentContainer(string pointer, EditTarget target)
    {
        JsonNode root = TargetRoot(target);
        string[] segments = JsonPointer.Parse(pointer);
        if (segments.Length == 0)
            throw new ArgumentException("The root has no parent.", nameof(pointer));
        string parentPointer = pointer[..pointer.LastIndexOf('/')];
        if (!JsonPointer.TryResolve(root, parentPointer, out JsonNode? parent) || parent is null)
            throw new ArgumentException($"No container at pointer: {parentPointer}", nameof(pointer));
        return (parent, parentPointer, segments[^1]);
    }
    
    private void PushContainerRecord(
        string containerPointer, string writePointer, JsonNode before, JsonNode container, EditTarget target)
    {
        PushRecord(new UndoRecord
        {
            Shape = UndoShape.ReplaceContainer,
            Target = target,
            Pointer = containerPointer,
            Old = before,
            New = container.DeepClone(),
        }, UndoStep.New, writePointer);
    }
    
    /// <summary>
    /// Write a temp file, then replace the original to prevent crash and destroy original data.
    /// </summary>
    private static void WriteFileAtomic(string path, string json)
    {
        string tempPath = path + ".tmp";
        File.WriteAllText(tempPath, json + Environment.NewLine);
        File.Move(tempPath, path, overwrite: true);
    }
}