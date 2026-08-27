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
    public required EditTarget Target { get; init; }
    public required string Pointer { get; init; }
    public JsonNode? Old { get; init; }
    public JsonNode? New { get; init; }
}

/// <summary>
/// Groups undo records that are applied or reverted as a single operation.
/// </summary>
internal sealed class UndoBatch
{
    public required IReadOnlyList<UndoRecord> Records { get; init; }
}

internal sealed class UndoLog
{
    private readonly Stack<UndoBatch> _undo = new();
    private readonly Stack<UndoBatch> _redo = new();

    /// <summary>
    /// Gets a value indicating whether an undo operation is available.
    /// </summary>
    public bool CanUndo => _undo.Count > 0;

    /// <summary>
    /// Gets a value indicating whether a redo operation is available.
    /// </summary>
    public bool CanRedo => _redo.Count > 0;

    public UndoBatch? NewestApplied
    {
        get
        {
            if (_undo.TryPeek(out UndoBatch? record))
                return record;
            return null;
        }
    }

    /// <summary>
    /// Adds an undo record and clears any redo records.
    /// </summary>
    /// <param name="batch">The undo record to add.</param>
    public void Push(UndoBatch batch)
    {
        _undo.Push(batch);
        _redo.Clear();
    }

    /// <summary>
    /// Attempts to remove the most recent undo record and restore it to the redo stack.
    /// </summary>
    /// <param name="batch">When this method returns <see langword="true"/>, contains the undo record that was removed; otherwise, <see langword="null"/>.</param>
    /// <returns><see langword="true"/> if an undo record was available and removed; otherwise, <see langword="false"/>.</returns>
    public bool TryPopUndo([NotNullWhen(true)] out UndoBatch? batch)
    {
        if (!_undo.TryPop(out batch))
            return false;
        _redo.Push(batch);
        return true;
    }

    /// <summary>
    /// Attempts to remove the most recent redo record and restore it to the undo stack.
    /// </summary>
    /// <param name="batch">When this method returns <see langword="true"/>, contains the redo record that was removed; otherwise, <see langword="null"/>.</param>
    /// <returns><see langword="true"/> if a redo record was available and removed; otherwise, <see langword="false"/>.</returns>
    public bool TryPopRedo([NotNullWhen(true)] out UndoBatch? batch)
    {
        if (!_redo.TryPop(out batch))
            return false;
        _undo.Push(batch);
        return true;
    }
}