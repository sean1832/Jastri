using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.IO;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

public sealed class DocumentViewModel: ViewModelBase, IDisposable
{
    private readonly Document _document;
    private readonly Dictionary<string, FieldViewModel> _fieldsByPointer = [];
    
    /// <summary>
    /// Builds the form for a document and starts listening for changes.
    /// </summary>
    /// <param name="document">The document to edit.</param>
    public DocumentViewModel(Document document)
    {
        _document = document;
        BuildFields();
        _document.Changed += OnDocumentChanged;
    }
    
    /// <summary>
    /// The fields shown in the form, in schema order.
    /// </summary>
    public ObservableCollection<FieldViewModel> Fields { get; } = [];
    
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
    /// Stops listening. Call this when the tab closes.
    /// </summary>
    public void Dispose()
    {
        _document.Changed -= OnDocumentChanged;
        
        // dispose all fields when disposable
        foreach (FieldViewModel field in Fields)
        {
            if (field is IDisposable disposable)
                disposable.Dispose();
        }
    }

    // ----------------HELPERS----------------
    private void BuildFields()
    {
        // dispose old fields first
        foreach (FieldViewModel old in Fields)
        {
            if (old is IDisposable disposable)
                disposable.Dispose();
        }
        Fields.Clear();
        _fieldsByPointer.Clear();
        
        foreach (FieldSchema child in _document.Schema.Children)
        {
            if (child.Hidden || child.IsSeparator)
                continue;

            string pointer = JsonPointer.Child("", child.Key);
            FieldViewModel? field = CreateField(child, pointer);
            if (field is null) 
                continue;  // a group or a list has no widget yet, skip it and keep going
            
            field.RefreshError();
            Fields.Add(field);
            _fieldsByPointer[pointer] = field;
        }
    }

    private void OnDocumentChanged(DocumentChange change)
    {
        if (change.Target == EditTarget.Schema)
        {
            BuildFields();
            return;
        }

        if (_fieldsByPointer.TryGetValue(change.Pointer, out FieldViewModel? field))
        {
            field.RefreshValue();
            field.RefreshError();
            return;
        }
        
        // a container is changed. Rebuilding all of it is correct while the form is flat
        BuildFields();
    }
    
    // A kind with no view model yet is skipped, so the form shows what it can edit.
    private FieldViewModel? CreateField(FieldSchema schema, string pointer)
    {
        switch (schema.Kind)
        {
            case FieldKind.String:
                if (schema.EnumValues.Count > 0)
                    return new ChoiceFieldViewModel(_document, schema, pointer);
                if (schema.Format is "date-time" or "date" or "time")
                    return new DateTimeFieldViewModel(_document, schema, pointer);
                if (schema.Widget is "colour" or "color" || schema.Format is "colour" or "color")
                    return new ColourFieldViewModel(_document, schema, pointer);
                if (schema.Widget is "image" or "file")
                    return new PathFieldViewModel(_document, schema, pointer);
                return new StringFieldViewModel(_document, schema, pointer);
            case FieldKind.Integer:
            case FieldKind.Number:
                return new NumberFieldViewModel(_document, schema, pointer);
            case FieldKind.Boolean:
                return new BooleanFieldViewModel(_document, schema, pointer);
            case FieldKind.Object:
            case FieldKind.Array:
                return null;
            default:
                throw new InvalidOperationException($"Unknown field kind: {schema.Kind}");
        }
    }
}