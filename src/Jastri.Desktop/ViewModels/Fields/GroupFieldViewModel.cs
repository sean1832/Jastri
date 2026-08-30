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
    private bool _isExpanded;
    
    private readonly bool _insideRow;

    public override IReadOnlyList<FieldViewModel> Children => _children;

    /// <inheritdoc/>
    protected override bool HostsFields => true;
    
    /// <summary>
    /// Creates a group bound to one pointer and builds the fields inside it.
    /// </summary>
    /// <param name="document">The document the group reads and writes.</param>
    /// <param name="schema">The rules for the group.</param>
    /// <param name="pointer">The JSON Pointer of the object.</param>
    /// <param name="insideRow">True when the field sits inside a repeated row on this page.</param>
    public GroupFieldViewModel(Document document, FieldSchema schema, string pointer, bool insideRow)
        : base(document, schema, pointer)
    {
        _insideRow = insideRow;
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
            RaisePropertyChanged();
        }
    }
    
    /// <summary>
    /// The first string child, whose value names this group in a list bar. Null when the group has none.
    /// </summary>
    public StringFieldViewModel? SummaryField
    {
        get
        {
            foreach (FieldViewModel child in _children)
            {
                if (child is StringFieldViewModel text)
                    return text;
            }

            return null;
        }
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
        RaisePropertyChanged(nameof(SummaryField));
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
            FieldViewModel? field = FieldFactory.Create(Document, child, pointer, _insideRow);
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