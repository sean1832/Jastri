using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// The shape of an Undo record
/// </summary>
internal enum UndoShape
{
    /// <summary>
    /// Old and new are the value at pointer
    /// </summary>
    SetValue,
    /// <summary>
    /// Old and new are clones of the whole container at pointer
    /// </summary>
    ReplaceContainer
}

/// <summary>
/// Single undoable edit.
/// </summary>
internal sealed class UndoRecord
{
    public required UndoShape Shape { get; init; }
    public required string Pointer { get; init; }
    public JsonNode? Old { get; init; }
    public JsonNode? New { get; init; }
}

internal sealed class UndoLog
{
    private readonly Stack<UndoRecord> _undo = new();
    private readonly Stack<UndoRecord> _redo = new();

    /// <summary>
    /// Gets a value indicating whether an undo operation is available.
    /// </summary>
    public bool CanUndo => _undo.Count > 0;

    /// <summary>
    /// Gets a value indicating whether a redo operation is available.
    /// </summary>
    public bool CanRedo => _redo.Count > 0;

    public UndoRecord? NewestApplied
    {
        get
        {
            if (_undo.TryPeek(out UndoRecord? record))
                return record;
            return null;
        }
    }

    /// <summary>
    /// Adds an undo record and clears any redo records.
    /// </summary>
    /// <param name="record">The undo record to add.</param>
    public void Push(UndoRecord record)
    {
        _undo.Push(record);
        _redo.Clear();
    }

    /// <summary>
    /// Attempts to remove the most recent undo record and restore it to the redo stack.
    /// </summary>
    /// <param name="record">When this method returns <see langword="true"/>, contains the undo record that was removed; otherwise, <see langword="null"/>.</param>
    /// <returns><see langword="true"/> if an undo record was available and removed; otherwise, <see langword="false"/>.</returns>
    public bool TryPopUndo([NotNullWhen(true)] out UndoRecord? record)
    {
        if (!_undo.TryPop(out record))
            return false;
        _redo.Push(record);
        return true;
    }

    /// <summary>
    /// Attempts to remove the most recent redo record and restore it to the undo stack.
    /// </summary>
    /// <param name="record">When this method returns <see langword="true"/>, contains the redo record that was removed; otherwise, <see langword="null"/>.</param>
    /// <returns><see langword="true"/> if a redo record was available and removed; otherwise, <see langword="false"/>.</returns>
    public bool TryPopRedo([NotNullWhen(true)] out UndoRecord? record)
    {
        if (!_redo.TryPop(out record))
            return false;
        _undo.Push(record);
        return true;
    }
}