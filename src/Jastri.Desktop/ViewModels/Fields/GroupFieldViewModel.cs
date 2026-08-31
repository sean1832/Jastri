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
    private bool _isOpen;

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
    
    /// <summary>
    /// True when the list holding this row folds its fields open under the bar.
    /// </summary>
    /// <remarks>Written by the list, because one row is open at a time.</remarks>
    public bool IsOpen
    {
        get => _isOpen;
        internal set
        {
            if (_isOpen == value)
                return;
            _isOpen = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>
    /// The name this row shows in a list bar. Empty when nothing in the row names it.
    /// </summary>
    public string RowName => RowLabel.Of(Document, Pointer) ?? "";

    /// <summary>
    /// Re-reads the name of this row. Called when a value inside it changes.
    /// </summary>
    internal void RefreshRowName()
    {
        RaisePropertyChanged(nameof(RowName));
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
    private void BuildChildren()
    {
        DisposeChildren();
        _children.Clear();

        foreach (FieldSchema child in Schema.Children)
        {
            if (child.Hidden || child.IsSeparator)
                continue;

            string pointer = JsonPointer.Child(Pointer, child.Key);
            FieldViewModel? field = FieldFactory.Create(Document, child, pointer, _openFolds, _depth);
            if (field == null)
                continue;
            
            field.RefreshError();
            _children.Add(field);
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