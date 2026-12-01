/** @type {import('../../types.js').AXObjectModelDefinition} */
const BusyIndicatorRole = {
  relatedConcepts: [
    {
      module: 'ARIA',
      concept: {
        attributes: [
          {
            name: 'aria-busy',
            value: 'true',
          },
        ],
      },
    },
  ],
  type: 'widget',
};

export default BusyIndicatorRole;
