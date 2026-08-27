using System.Text.Json;
using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// What happened, and where, after every mutation.
/// </summary>
public readonly record struct DocumentChange(string Pointer, ChangeKind Kind);

/// <summary>
/// Represents a mutable JSON document with change notifications and undo/redo support.
/// </summary>
public sealed class Document
{
    private readonly JsonNode _root;
    private readonly UndoLog _undoLog = new();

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
    /// Gets a value indicating whether an undo operation is available.
    /// </summary>
    public bool CanUndo => _undoLog.CanUndo;

    /// <summary>
    /// Gets a value indicating whether a previously undone change can be redone.
    /// </summary>
    public bool CanRedo => _undoLog.CanRedo;

    /// <summary>
    /// Parses JSON text into a document.
    /// </summary>
    /// <param name="json">The JSON text to parse. The root value cannot be JSON <c>null</c>.</param>
    /// <returns>A document containing the parsed JSON root.</returns>
    /// <exception cref="ArgumentNullException"><paramref name="json"/> is <c>null</c>.</exception>
    /// <exception cref="JsonException">The supplied text is not valid JSON.</exception>
    /// <exception cref="ArgumentException">The parsed JSON root is <c>null</c>.</exception>
    public static Document Parse(string json)
    {
        JsonNode? root = JsonNode.Parse(json);
        if (root is null)
            throw new ArgumentException("The document root cannot be JSON null.");
        return new Document(root);
    }

    /// <summary>
    /// Replaces the JSON value at the specified pointer with a copy of the supplied value.
    /// </summary>
    /// <param name="pointer">The JSON Pointer identifying an existing non-root value to replace.</param>
    /// <param name="value">The replacement value, or <c>null</c> to store a JSON null value.</param>
    /// <exception cref="ArgumentException">
    /// <paramref name="pointer"/> does not identify an existing value, or identifies the document root.
    /// </exception>
    public void Set(string pointer, JsonNode? value)
    {
        if (!JsonPointer.TryResolve(_root, pointer, out JsonNode? oldValue))
            throw new ArgumentException($"No value at pointer: {pointer}");
        if (ReferenceEquals(oldValue, _root))
            throw new ArgumentException("Cannot set the root.");

        var record = new UndoRecord
        {
            Shape = UndoShape.SetValue,
            Pointer = pointer,
            Old = oldValue?.DeepClone(),
            New = value?.DeepClone()
        };
        JsonPointer.Write(_root, pointer, value?.DeepClone());
        _undoLog.Push(record);
        Changed?.Invoke(new DocumentChange(pointer, ChangeKind.Set));
    }

    /// <summary>
    /// Reverts the most recent change, restoring the previous value at the affected JSON Pointer.
    /// </summary>
    /// <remarks>
    /// If there are no changes available to undo, this method does nothing. When a change is reverted,
    /// the <see cref="Changed"/> event is raised with <see cref="ChangeKind.Undo"/>.
    /// </remarks>
    public void Undo()
    {
        if (!_undoLog.TryPopUndo(out UndoRecord? record))
            return;
        JsonPointer.Write(_root, record.Pointer, record.Old?.DeepClone());
        Changed?.Invoke(new DocumentChange(record.Pointer, ChangeKind.Undo));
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
        if (!_undoLog.TryPopRedo(out UndoRecord? record))
            return;
        JsonPointer.Write(_root, record.Pointer, record.Old?.DeepClone());
        Changed?.Invoke(new DocumentChange(record.Pointer, ChangeKind.Redo));
    }
}