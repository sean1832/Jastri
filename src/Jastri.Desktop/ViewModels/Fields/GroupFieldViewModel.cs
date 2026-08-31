using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// An object shown as a folding group of nested fields.
/// </summary>
public sealed class GroupFieldViewModel : FieldViewModel, IDisposable
{
    private readonly ObservableCollection<FieldViewModel> _children = [];
    private readonly ISet<string> _openFolds;
    private bool _isExpanded;

    private readonly int _depth;

    public override IReadOnlyList<FieldViewModel> Children => _children;

    /// <inheritdoc/>
    protected override bool HostsFields => true;
    
    /// <summary>
    /// Creates a group bound to one pointer and builds the fields inside it.
    /// </summary>
    /// <param name="document">The document the group reads and writes.</param>
    /// <param name="schema">The rules for the group.</param>
    /// <param name="pointer">The JSON Pointer of the object.</param>
    /// <param name="openFolds">The pointers of the containers the user left open.</param>
    /// <param name="depth">How many object list rows on this page hold the group.</param>
    public GroupFieldViewModel(Document document, FieldSchema schema, string pointer,ISet<string> openFolds, int depth)
        : base(document, schema, pointer)
    {
        _depth = depth;
        _openFolds = openFolds;
        _isExpanded = openFolds.Contains(pointer);
        if (!JsonPointer.TryResolve(document.Root, pointer, out _))
            Write(new JsonObject()); // write an empty `{}`
        BuildChildren();
    }
    
    /// <summary>
    /// True when the group is open
    /// </summary>
    public bool IsExpanded
    {
        get => _isExpanded;
        set
        {
            if (_isExpanded == value)
                return;
            _isExpanded = value;
            if (value)
                _openFolds.Add(Pointer);
            else
                _openFolds.Remove(Pointer);
            RaisePropertyChanged();
        }
    }
    
    /// <inheritdoc/>
    /// <remarks>A key inside the row names it, either the one the shape names or the first text one.</remarks>
    public override string RowName => RowLabel.Of(Document, Pointer) ?? "";

    /// <summary>True when the group offers a control that adds a key.</summary>
    /// <remarks>A group is an object, so the key gate is the whole answer. See [[CanEditKey]].</remarks>
    public bool CanAddKey => AllowsKeyEdit(Document, IsDesignMode);

    /// <inheritdoc/>
    /// <remarks>The gate reads the mode, and a group alive across the switch must re-read it.</remarks>
    protected override void OnDesignModeChanged()
    {
        RaisePropertyChanged(nameof(CanAddKey));
    }

    /// <summary>
    /// Re-reads the shape and rebuilds the fields inside the group.
    /// </summary>
    /// <remarks>
    /// For an inferred schema, where the keys an object holds are read from the object itself.
    /// Rebuilding the whole form instead shuts every fold and loses the scroll.
    /// </remarks>
    internal void RefreshShape()
    {
        Schema = Document.FindSchema(Pointer)
            ?? Document.Describe(JsonPointer.Resolve(Document.Root, Pointer));
        BuildChildren();
    }

    /// <inheritdoc/>
    public override void RefreshValue()
    {
        // the schema fixes the child set, so an edit only moves values. rebuilding here would
        // throw away every nested fold state and reset the scroll.
        foreach (FieldViewModel child in _children)
        {
            child.RefreshValue();
            child.RefreshError();
        }
        RaisePropertyChanged(nameof(RowName));
    }
    
    /// <summary>
    /// Does nothing. Validate on an object returns its children's errors, and each child shows its own.
    /// </summary>
    public override void RefreshError()
    {
    }
    
    /// <summary>
    /// Releases every field inside the group.
    /// </summary>
    public void Dispose()
    {
        DisposeChildren();
    }

    // ----------------HELPERS----------------
    // A rebuilt field takes a new view, and the new view holds none of what the old one did:
    // the folds inside it, its scroll and its focus all go. A key landing beside a field says
    // nothing about that field, so a field still standing on its slot is kept.
    private void BuildChildren()
    {
        int slot = 0;
        foreach (FieldSchema child in Schema.Children)
        {
            if (child.Hidden || child.IsSeparator)
                continue;

            string pointer = JsonPointer.Child(Pointer, child.Key);
            if (slot < _children.Count
                && _children[slot].Pointer == pointer
                && _children[slot].Kind == child.Kind)
            {
                _children[slot].RefreshCaption();
                _children[slot].RefreshValue();
                _children[slot].RefreshError();
                slot++;
                continue;
            }

            // the slot holds another field, so it and every field after it are built again
            TruncateChildren(slot);

            FieldViewModel? field = FieldFactory.Create(Document, child, pointer, _openFolds, _depth);
            if (field == null)
                continue;

            field.RefreshError();
            field.IsDesignMode = IsDesignMode;
            _children.Add(field);
            slot++;
        }

        TruncateChildren(slot);
    }

    // Drops the fields from one slot on, which are the ones the new shape did not claim.
    private void TruncateChildren(int slot)
    {
        while (_children.Count > slot)
        {
            FieldViewModel stale = _children[^1];
            _children.RemoveAt(_children.Count - 1);
            if (stale is IDisposable spent)
                spent.Dispose();
        }
    }

    private void DisposeChildren()
    {
        foreach (FieldViewModel child in _children)
        {
            if (child is IDisposable disposable)
                disposable.Dispose();
        }
    }
}